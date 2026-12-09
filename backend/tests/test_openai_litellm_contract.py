import pytest

import repositories.openai as openai_repo


@pytest.mark.asyncio
async def test_retrieval_embedding_uses_litellm_embedding_contract(monkeypatch):
    captured = {}

    async def fake_request(method, path, *, json=None, params=None):
        captured.update(method=method, path=path, json=json)
        return {"data": [{"embedding": [0.25] * 384}]}

    monkeypatch.setattr(openai_repo, "_request_json", fake_request)

    embedding = await openai_repo.create_llm_embedding("document question")

    assert captured["method"] == "POST"
    assert captured["path"] == "/embeddings"
    assert captured["json"]["model"] == "local-embeddings"
    assert len(embedding) == 1536
