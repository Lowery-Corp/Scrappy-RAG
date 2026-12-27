import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import patch

from repositories import user_conversation as chat
from repositories.openai import OpenAIStreamEvent


class FakeSession:
    def __init__(self, files):
        self.files = files

    async def scalars(self, statement):
        return self.files


class ChatRetrievalTests(unittest.IsolatedAsyncioTestCase):
    async def test_retrieval_context_has_global_chunk_cap(self):
        first_id, second_id = uuid.uuid4(), uuid.uuid4()
        session = FakeSession([
            SimpleNamespace(file_id=first_id, original_filename="first.pdf", embedding_model="qwen3-embedding-0.6b"),
            SimpleNamespace(file_id=second_id, original_filename="second.pdf", embedding_model="nomic-embed-text-v1.5"),
        ])

        async def chunks(**kwargs):
            return [SimpleNamespace(file_id=kwargs["file_ids"][0], chunk_index=index, chunk_text=f"Excerpt {index}") for index in range(10)]

        with (
            patch.object(chat, "create_llm_embedding", return_value=[0.1] * 384) as embed,
            patch.object(chat, "list_file_chunk_dimensions", return_value=[384]),
            patch.object(chat, "list_file_chunks", chunks),
        ):
            instructions = await chat._build_relevant_file_instructions(
                user_id=uuid.uuid4(), relevant_file_ids=[first_id, second_id], message_text="Question",
                session=session, embedding_model="qwen3-embedding-0.6b",
            )
        self.assertEqual(instructions.count("Excerpt "), 8)
        self.assertEqual(embed.call_count, 1)

    async def test_no_selected_files_does_not_query_any_documents(self):
        session = FakeSession([])
        with (
            patch.object(chat, "create_llm_embedding") as embed,
            patch.object(chat, "list_file_chunks") as chunks,
        ):
            instructions = await chat._build_relevant_file_instructions(
                user_id=uuid.uuid4(), relevant_file_ids=[], message_text="Question",
                session=session, embedding_model="qwen3-embedding-0.6b",
            )
        self.assertIn("No documents selected", instructions)
        embed.assert_not_called()
        chunks.assert_not_called()

    async def test_openai_file_uses_its_recorded_embedding_model(self):
        file_id = uuid.uuid4()
        session = FakeSession([
            SimpleNamespace(
                file_id=file_id, original_filename="report.pdf",
                embedding_model="openai:text-embedding-3-small",
            )
        ])
        models_used = []

        async def embed(text, model):
            models_used.append(model)
            return [0.2] * 1536

        async def chunks(**kwargs):
            self.assertEqual(len(kwargs["embedding"]), 1536)
            return [SimpleNamespace(file_id=file_id, chunk_index=0, chunk_text="Relevant")]

        with (
            patch.object(chat, "create_llm_embedding", embed),
            patch.object(chat, "list_file_chunk_dimensions", return_value=[1536]),
            patch.object(chat, "list_file_chunks", chunks),
        ):
            instructions = await chat._build_relevant_file_instructions(
                user_id=uuid.uuid4(), relevant_file_ids=[file_id], message_text="Summarize",
                session=session, embedding_model="qwen3-embedding-0.6b",
            )

        self.assertEqual(models_used, ["openai:text-embedding-3-small"])
        self.assertIn("Relevant", instructions)

    async def test_uses_each_selected_files_recorded_embedding_model(self):
        first_id, second_id = uuid.uuid4(), uuid.uuid4()
        session = FakeSession([
            SimpleNamespace(file_id=first_id, original_filename="first.pdf", embedding_model="qwen3-embedding-0.6b"),
            SimpleNamespace(file_id=second_id, original_filename="second.pdf", embedding_model="nomic-embed-text-v1.5"),
        ])
        embedded_models = []
        searched_ids = []

        async def embed(text, model):
            embedded_models.append(model)
            return [0.1] * 384

        async def chunks(**kwargs):
            searched_ids.extend(kwargs["file_ids"])
            file_id = kwargs["file_ids"][0]
            return [SimpleNamespace(file_id=file_id, chunk_index=0, chunk_text="Relevant text")]

        async def dimensions(**kwargs):
            return [1536] if kwargs["file_ids"] == [first_id] else [384]

        with (
            patch.object(chat, "create_llm_embedding", embed),
            patch.object(chat, "list_file_chunk_dimensions", dimensions),
            patch.object(chat, "list_file_chunks", chunks),
        ):
            instructions = await chat._build_relevant_file_instructions(
                user_id=uuid.uuid4(), relevant_file_ids=[first_id, second_id],
                message_text="Compare", session=session, embedding_model="qwen3-embedding-0.6b",
            )

        self.assertEqual(embedded_models, ["qwen3-embedding-0.6b", "nomic-embed-text-v1.5"])
        self.assertEqual(searched_ids, [first_id, second_id])
        self.assertIn("first.pdf", instructions)
        self.assertIn("second.pdf", instructions)

    async def test_message_queries_chunks_before_sending_context_to_local_llm(self):
        user_id = uuid.uuid4()
        file_id = uuid.uuid4()
        conversation_id = uuid.uuid4()
        session = FakeSession([
            SimpleNamespace(
                file_id=file_id,
                original_filename="report.pdf",
                embedding_model="text-embedding-qwen3-embedding-0.6b",
            )
        ])
        calls = []

        async def conversation_state(**kwargs):
            return {"openai_conversation_id": "local-conversation", "relevant_file_ids": [file_id]}

        async def embed(text, model):
            calls.append("embed")
            self.assertEqual((text, model), ("What does the report say?", "qwen3-embedding-0.6b"))
            return [0.1] * 1024

        async def chunks(**kwargs):
            calls.append("chunks")
            self.assertEqual(kwargs["file_ids"], [file_id])
            self.assertEqual(kwargs["embedding_status"], "complete")
            self.assertEqual(len(kwargs["embedding"]), 1536)
            self.assertEqual(kwargs["embedding"][:1024], [0.1] * 1024)
            self.assertEqual(kwargs["embedding"][1024:], [0.0] * 512)
            return [SimpleNamespace(file_id=file_id, chunk_index=3, chunk_text="The result is 42.")]

        async def response(**kwargs):
            calls.append("llm")
            self.assertEqual(kwargs["model"], "qwen3.6-35b-a3b")
            self.assertEqual(kwargs["input"], "What does the report say?")
            self.assertIn("File: report.pdf, chunk 3\nThe result is 42.", kwargs["instructions"])
            return {"id": "reply-1", "output_text": "The result is 42."}

        async def save_response(**kwargs):
            return kwargs["message_text"]

        with (
            patch.object(chat, "get_or_create_openai_conversation_id", conversation_state),
            patch.object(chat, "create_llm_embedding", embed),
            patch.object(chat, "list_file_chunk_dimensions", return_value=[1536]),
            patch.object(chat, "list_file_chunks", chunks),
            patch.object(chat, "create_openai_response", response),
            patch.object(chat, "create_llm_response_conversation_message", save_response),
        ):
            answer = await chat.create_openai_response_conversation_message(
                user_id=user_id,
                conversation_id=conversation_id,
                message_text="What does the report say?",
                session=session,
                chat_model="qwen3.6-35b-a3b",
                embedding_model="qwen3-embedding-0.6b",
            )

        self.assertEqual(calls, ["embed", "chunks", "llm"])
        self.assertEqual(answer, "The result is 42.")

    async def test_streaming_message_sends_retrieved_chunks_to_local_llm(self):
        file_id = uuid.uuid4()
        session = FakeSession([
            SimpleNamespace(file_id=file_id, original_filename="notes.pdf", embedding_model=None)
        ])
        calls = []

        async def conversation_state(**kwargs):
            return {"openai_conversation_id": "local-conversation", "relevant_file_ids": [file_id]}

        async def embed(text, model):
            calls.append("embed")
            return [0.1] * 1024

        async def chunks(**kwargs):
            calls.append("chunks")
            self.assertEqual(kwargs["file_ids"], [file_id])
            self.assertEqual(len(kwargs["embedding"]), 1024)
            return [SimpleNamespace(file_id=file_id, chunk_index=0, chunk_text="Notes content.")]

        async def stream(**kwargs):
            calls.append("llm")
            self.assertIn("Notes content.", kwargs["instructions"])
            self.assertEqual(kwargs["model"], "qwen3.6-35b-a3b")
            yield OpenAIStreamEvent(event_type="delta", text="Answer")

        with (
            patch.object(chat, "get_or_create_openai_conversation_id", conversation_state),
            patch.object(chat, "create_llm_embedding", embed),
            patch.object(chat, "list_file_chunk_dimensions", return_value=[1024]),
            patch.object(chat, "list_file_chunks", chunks),
            patch.object(chat, "stream_openai_response_text", stream),
        ):
            events = [event async for event in chat.stream_openai_response_conversation_text(
                user_id=uuid.uuid4(),
                conversation_id=uuid.uuid4(),
                message_text="Summarize the notes",
                session=session,
                chat_model="qwen3.6-35b-a3b",
                embedding_model="qwen3-embedding-0.6b",
            )]

        self.assertEqual(calls, ["embed", "chunks", "llm"])
        self.assertEqual(events[0].text, "Answer")


if __name__ == "__main__":
    unittest.main()
