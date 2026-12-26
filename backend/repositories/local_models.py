"""LiteLLM model catalog and local embedding requests."""

from typing import Any

from httpx import HTTPError, HTTPStatusError

from core.config import settings
from core.validation import validate_vector_dimensions
from httpxC.http_client import http_client


class LocalModelError(Exception):
    pass


def headers() -> dict[str, str]:
    if not settings.lite_llm_api_key:
        raise LocalModelError("LITE_LLM_API_KEY is not configured")
    return {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.lite_llm_api_key}",
    }


def url(path: str) -> str:
    base_url = settings.lite_llm_base_url.rstrip("/")
    if not base_url:
        raise LocalModelError("LITE_LLM_BASE_URL is not configured")
    return f"{base_url}/{path.lstrip('/')}"


async def request_json(
    method: str,
    path: str,
    *,
    json: dict[str, Any] | None = None,
    params: dict[str, Any] | None = None,
) -> dict[str, Any]:
    try:
        request_options: dict[str, Any] = {}
        if path == "/chat/completions":
            request_options["timeout"] = settings.lite_llm_chat_timeout_seconds
        elif path == "/models":
            request_options["timeout"] = 5.0
        response = await http_client.request(
            method, url(path), headers=headers(), json=json, params=params,
            **request_options,
        )
        response.raise_for_status()
        data = response.json()
    except HTTPStatusError as exc:
        raise LocalModelError(exc.response.text) from exc
    except HTTPError as exc:
        raise LocalModelError("LiteLLM request failed") from exc
    if not isinstance(data, dict):
        raise LocalModelError("LiteLLM returned an unexpected response")
    return data


async def list_models() -> list[str]:
    response = await request_json("GET", "/models")
    models = response.get("data")
    if not isinstance(models, list):
        raise LocalModelError("LiteLLM returned an invalid model list")
    return [item["id"] for item in models if isinstance(item, dict) and isinstance(item.get("id"), str)]


async def create_embedding(text: str, model: str) -> list[float]:
    response = await request_json(
        "POST", "/embeddings",
        json={"model": model, "input": text, "encoding_format": "float"},
    )
    data = response.get("data")
    if not isinstance(data, list) or not data or not isinstance(data[0], dict):
        raise LocalModelError("LiteLLM returned an invalid embedding response")
    return validate_vector_dimensions(data[0].get("embedding", []))
