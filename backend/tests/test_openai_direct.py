import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException

from api.v1.endpoints import models as models_endpoint
from repositories import openai as openai_repo
from repositories import model_repository, local_models


class FakeResponse:
    def __init__(self, data):
        self.data = data

    def raise_for_status(self):
        return None

    def json(self):
        return self.data


class FakeStream:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return None

    def raise_for_status(self):
        return None

    async def aiter_lines(self):
        yield 'data: {"type":"response.output_text.delta","delta":"Hello"}'
        yield 'data: {"type":"response.completed","response":{"id":"response-1"}}'
        yield 'data: [DONE]'


class OpenAIModelTests(unittest.IsolatedAsyncioTestCase):
    async def test_model_menu_uses_cached_catalog(self):
        cached = {"chat_models": ["cached-model"], "embedding_models": [], "model_list_errors": []}
        with (
            patch.object(models_endpoint.app_cache, "read_json", AsyncMock(return_value=SimpleNamespace(value=cached, generation="0"))),
            patch.object(models_endpoint, "list_available_models", AsyncMock()) as provider_list,
        ):
            result = await models_endpoint.list_models()
        self.assertEqual(result, cached)
        provider_list.assert_not_awaited()

    async def test_model_menu_combines_proxy_and_openai_models(self):
        with (
            patch.object(local_models, "list_models", AsyncMock(return_value=["qwen3.6-35b-a3b", "qwen3-embedding-0.6b"])),
            patch.object(openai_repo, "list_openai_models", AsyncMock(return_value=["gpt-test", "text-embedding-3-small"])),
        ):
            result = await models_endpoint.list_models()

        self.assertEqual(result["chat_models"], ["qwen3.6-35b-a3b", "openai:gpt-test"])
        self.assertEqual(result["embedding_models"], ["qwen3-embedding-0.6b", "openai:text-embedding-3-small"])

    async def test_openai_chat_model_uses_direct_responses_api(self):
        request = AsyncMock(return_value=FakeResponse({"id": "response-1", "output_text": "Hello"}))
        with (
            patch.object(openai_repo.settings, "openai_api_key", "test-key"),
            patch.object(openai_repo.settings, "openai_api_url", "https://api.openai.com/v1"),
            patch.object(openai_repo.http_client, "request", request),
        ):
            response = await openai_repo.create_openai_response(
                input="Hello", model="openai:gpt-test", instructions="Use the document"
            )

        self.assertEqual(response["output_text"], "Hello")
        args, kwargs = request.call_args
        self.assertEqual(args[0], "POST")
        self.assertTrue(args[1].endswith("/responses"))
        self.assertEqual(kwargs["json"]["model"], "gpt-test")
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer test-key")

    async def test_openai_embedding_uses_direct_api_and_selected_model(self):
        request = AsyncMock(return_value=FakeResponse({"data": [{"embedding": [0.2] * 1536}]}))
        with (
            patch.object(openai_repo.settings, "openai_api_key", "test-key"),
            patch.object(openai_repo.settings, "openai_api_url", "https://api.openai.com/v1"),
            patch.object(openai_repo.http_client, "request", request),
        ):
            embedding = await model_repository.create_embedding(
                "document question", "openai:text-embedding-3-small"
            )

        self.assertEqual(len(embedding), 1536)
        args, kwargs = request.call_args
        self.assertEqual((args[0], args[1]), ("POST", "https://api.openai.com/v1/embeddings"))
        self.assertEqual(kwargs["json"]["model"], "text-embedding-3-small")
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer test-key")

    async def test_openai_model_list_only_offers_chat_models(self):
        request = AsyncMock(return_value=FakeResponse({"data": [
            {"id": "gpt-test"}, {"id": "gpt-test-embedding"},
            {"id": "gpt-live-1.2"}, {"id": "o3-test"},
        ]}))
        with (
            patch.object(openai_repo.settings, "openai_api_key", "test-key"),
            patch.object(openai_repo.http_client, "request", request),
        ):
            models = await openai_repo.list_openai_chat_models()

        self.assertEqual(models, ["openai:gpt-test", "openai:o3-test"])

    async def test_unverified_models_are_not_added_when_lists_fail(self):
        with (
            patch.object(local_models, "list_models", AsyncMock(side_effect=RuntimeError("offline"))),
            patch.object(openai_repo, "list_openai_models", AsyncMock(side_effect=RuntimeError("offline"))),
        ):
            with self.assertRaises(HTTPException) as error:
                await models_endpoint.list_models()

        self.assertEqual(error.exception.status_code, 502)

    async def test_one_failed_list_does_not_hide_the_other(self):
        with (
            patch.object(local_models, "list_models", AsyncMock(return_value=["local-chat"])),
            patch.object(openai_repo, "list_openai_models", AsyncMock(side_effect=RuntimeError("offline"))),
        ):
            result = await models_endpoint.list_models()

        self.assertEqual(result["chat_models"], ["local-chat"])
        self.assertEqual(result["model_list_errors"], ["OpenAI model list unavailable: request failed"])

    async def test_openai_model_url_accepts_api_root_or_versioned_url(self):
        with patch.object(openai_repo.settings, "openai_api_url", "https://api.openai.com"):
            self.assertEqual(openai_repo._openai_url("models"), "https://api.openai.com/v1/models")
        with patch.object(openai_repo.settings, "openai_api_url", "https://api.openai.com/v1"):
            self.assertEqual(openai_repo._openai_url("models"), "https://api.openai.com/v1/models")

    async def test_openai_model_list_reads_all_pages_and_skips_shutdown_models(self):
        request = AsyncMock(side_effect=[
            FakeResponse({"data": [
                {"id": "gpt-6.3-astra"},
                {"id": "gpt-5.5", "shutdown_date": "2020-01-01T00:00:00Z"},
            ], "has_more": True, "last_id": "page-one"}),
            FakeResponse({"data": [
                {"id": "gpt-6.2-sol"}, {"id": "gpt-6.1-terra"},
                {"id": "gpt-6-luna"}, {"id": "gpt-6-codex"},
            ], "has_more": False}),
        ])
        with (
            patch.object(openai_repo.settings, "openai_api_key", "test-key"),
            patch.object(openai_repo.http_client, "request", request),
        ):
            models = await openai_repo.list_openai_chat_models()

        self.assertEqual(models, [
            "openai:gpt-6.3-astra", "openai:gpt-6.2-sol",
            "openai:gpt-6.1-terra", "openai:gpt-6-luna", "openai:gpt-6-codex",
        ])
        self.assertEqual(request.call_args.kwargs["params"]["after"], "page-one")

    async def test_openai_chat_model_streams_from_responses_api(self):
        with (
            patch.object(openai_repo.settings, "openai_api_key", "test-key"),
            patch.object(openai_repo.http_client, "stream", return_value=FakeStream()) as stream,
        ):
            events = [event async for event in openai_repo.stream_openai_response_text(
                input="Hello", model="openai:gpt-test", instructions="Use the document"
            )]

        self.assertEqual([event.event_type for event in events], ["delta", "completed"])
        self.assertEqual(events[0].text, "Hello")
        self.assertEqual(events[1].response_id, "response-1")
        self.assertTrue(stream.call_args.args[1].endswith("/responses"))
        self.assertEqual(stream.call_args.kwargs["json"]["model"], "gpt-test")


if __name__ == "__main__":
    unittest.main()
