import pytest

import repositories.openai as openai_repo
import repositories.local_models as local_models


@pytest.mark.asyncio
async def test_retrieval_embedding_uses_litellm_embedding_contract(monkeypatch):
    captured = {}

    async def fake_request(method, path, *, json=None, params=None):
        captured.update(method=method, path=path, json=json)
        return {"data": [{"embedding": [0.25] * 384}]}

    monkeypatch.setattr(local_models, "request_json", fake_request)

    embedding = await openai_repo.create_llm_embedding("document question", model="qwen3-embedding-0.6b")

    assert captured["method"] == "POST"
    assert captured["path"] == "/embeddings"
    assert captured["json"]["model"] == "qwen3-embedding-0.6b"
    assert len(embedding) == 384
    assert embedding == [0.25] * 384


@pytest.mark.asyncio
async def test_chat_uses_selected_litellm_model(monkeypatch):
    captured = {}

    async def fake_request(method, path, *, json=None, params=None):
        captured.update(method=method, path=path, json=json)
        return {"id": "reply-1", "choices": [{"message": {"content": "Hello"}}]}

    monkeypatch.setattr(openai_repo, "_request_json", fake_request)
    response = await openai_repo.create_openai_response(
        input="Hello", model="gemma-4-26b-a4b", instructions="Retrieved excerpt: report text"
    )
    assert captured["path"] == "/chat/completions"
    assert captured["json"]["model"] == "gemma-4-26b-a4b"
    assert captured["json"]["messages"] == [
        {"role": "system", "content": "Retrieved excerpt: report text"},
        {"role": "user", "content": "Hello"},
    ]
    assert response["output_text"] == "Hello"


@pytest.mark.asyncio
async def test_model_list_uses_configured_litellm_key(monkeypatch):
    class Response:
        def raise_for_status(self):
            return None

        def json(self):
            return {"data": [{"id": "qwen3.6-35b-a3b"}, {"id": "qwen3-embedding-0.6b"}]}

    captured = {}

    async def fake_request(method, url, *, headers, json=None, params=None, timeout=None):
        captured.update(method=method, url=url, headers=headers)
        return Response()

    monkeypatch.setattr(local_models.settings, "lite_llm_api_key", "test-key")
    monkeypatch.setattr(local_models.http_client, "request", fake_request)

    models = await openai_repo.list_litellm_models()

    assert models == ["qwen3.6-35b-a3b", "qwen3-embedding-0.6b"]
    assert captured["method"] == "GET"
    assert captured["url"].endswith("/v1/models")
    assert captured["headers"]["Authorization"] == "Bearer test-key"
