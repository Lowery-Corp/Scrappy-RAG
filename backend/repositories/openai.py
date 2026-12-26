from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import uuid
from typing import Any

from httpx import HTTPError, HTTPStatusError

from core.config import settings
from core.models import select_chat_model
from core.validation import validate_vector_dimensions
from httpxC.http_client import http_client
from repositories.local_models import (
    headers as _headers,
    url as _url,
    request_json as _request_json,
    list_models as list_litellm_models,
)


class OpenAIRepositoryError(Exception):
    pass


def _openai_headers() -> dict[str, str]:
    if not settings.openai_api_key:
        raise OpenAIRepositoryError("OPENAI_API_KEY is not configured")
    return {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {settings.openai_api_key}",
    }


def _openai_url(path: str) -> str:
    base_url = (settings.openai_api_url or "https://api.openai.com").rstrip("/")
    if not base_url.endswith("/v1"):
        base_url = f"{base_url}/v1"
    return f"{base_url}/{path.lstrip('/')}"


async def list_openai_models() -> list[str]:
    if not settings.openai_api_key:
        return []
    available_models: list[str] = []
    seen_models: set[str] = set()
    seen_cursors: set[str] = set()
    cursor: str | None = None

    while True:
        params: dict[str, str | int] = {"limit": 100}
        if cursor:
            params["after"] = cursor
        try:
            response = await http_client.request(
                "GET", _openai_url("models"), headers=_openai_headers(),
                params=params, timeout=5.0,
            )
            response.raise_for_status()
            data = response.json()
        except HTTPStatusError as exc:
            raise OpenAIRepositoryError(
                f"OpenAI model list returned HTTP {exc.response.status_code}"
            ) from exc
        except HTTPError as exc:
            raise OpenAIRepositoryError(
                f"OpenAI model list request failed ({type(exc).__name__})"
            ) from exc
        except ValueError as exc:
            raise OpenAIRepositoryError("OpenAI returned invalid model list JSON") from exc

        models = data.get("data") if isinstance(data, dict) else None
        if not isinstance(models, list):
            raise OpenAIRepositoryError("OpenAI returned an invalid model list")

        for item in models:
            if not isinstance(item, dict):
                continue
            model_id = item.get("id")
            if not isinstance(model_id, str) or model_id in seen_models:
                continue
            shutdown_date = item.get("shutdown_date")
            if shutdown_date:
                try:
                    shutdown_at = datetime.fromisoformat(str(shutdown_date).replace("Z", "+00:00"))
                    if shutdown_at.tzinfo is None:
                        shutdown_at = shutdown_at.replace(tzinfo=timezone.utc)
                    if shutdown_at <= datetime.now(timezone.utc):
                        continue
                except ValueError:
                    continue
            seen_models.add(model_id)
            available_models.append(model_id)

        if not data.get("has_more"):
            return available_models
        cursor = data.get("last_id")
        if not isinstance(cursor, str) or cursor in seen_cursors:
            raise OpenAIRepositoryError("OpenAI returned an invalid model cursor")
        seen_cursors.add(cursor)


def chat_model_ids(model_ids: list[str]) -> list[str]:
    unsupported = ("embedding", "audio", "realtime", "transcribe", "tts", "image", "search", "live")
    return [
        f"openai:{model_id}" for model_id in model_ids
        if (model_id.startswith(("gpt-", "chatgpt-", "o1", "o3", "o4")) or model_id == "chat-latest")
        and not any(part in model_id for part in unsupported)
    ]


def embedding_model_ids(model_ids: list[str]) -> list[str]:
    return ["openai:text-embedding-3-small"] if "text-embedding-3-small" in model_ids else []


async def list_openai_chat_models() -> list[str]:
    return chat_model_ids(await list_openai_models())


async def create_openai_embedding(text: str, model: str) -> list[float]:
    if model != "openai:text-embedding-3-small":
        raise OpenAIRepositoryError("Unsupported OpenAI embedding model")
    try:
        response = await http_client.request(
            "POST", _openai_url("embeddings"), headers=_openai_headers(),
            json={"model": model.removeprefix("openai:"), "input": text, "encoding_format": "float"},
        )
        response.raise_for_status()
        data = response.json()
    except HTTPStatusError as exc:
        raise OpenAIRepositoryError(f"OpenAI embedding request returned HTTP {exc.response.status_code}") from exc
    except HTTPError as exc:
        raise OpenAIRepositoryError("OpenAI embedding request failed") from exc
    embeddings = data.get("data") if isinstance(data, dict) else None
    if not isinstance(embeddings, list) or not embeddings or not isinstance(embeddings[0], dict):
        raise OpenAIRepositoryError("OpenAI returned an invalid embedding response")
    return validate_vector_dimensions(embeddings[0].get("embedding", []))


async def create_openai_conversation(
    *,
    metadata: dict[str, Any] | None = None,
    items: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {}
    if metadata is not None:
        body["metadata"] = metadata
    if items is not None:
        body["items"] = items

    return {"id": f"local-{uuid.uuid4()}"}


async def retrieve_openai_conversation(openai_conversation_id: str) -> dict[str, Any]:
    return await _request_json("GET", f"/v1/conversations/{openai_conversation_id}")


async def update_openai_conversation(
    openai_conversation_id: str,
    *,
    metadata: dict[str, Any],
) -> dict[str, Any]:
    return await _request_json(
        "POST",
        f"/v1/conversations/{openai_conversation_id}",
        json={"metadata": metadata},
    )


async def delete_openai_conversation(openai_conversation_id: str) -> dict[str, Any]:
    return await _request_json("DELETE", f"/v1/conversations/{openai_conversation_id}")


async def create_openai_conversation_item(
    openai_conversation_id: str,
    item: dict[str, Any],
) -> dict[str, Any]:
    return await _request_json(
        "POST",
        f"/v1/conversations/{openai_conversation_id}/items",
        json=item,
    )


async def retrieve_openai_conversation_item(
    openai_conversation_id: str,
    item_id: str,
) -> dict[str, Any]:
    return await _request_json(
        "GET",
        f"/v1/conversations/{openai_conversation_id}/items/{item_id}",
    )


async def list_openai_conversation_items(
    openai_conversation_id: str,
    *,
    limit: int | None = None,
    order: str | None = None,
    after: str | None = None,
) -> dict[str, Any]:
    params = {
        key: value
        for key, value in {
            "limit": limit,
            "order": order,
            "after": after,
        }.items()
        if value is not None
    }
    return await _request_json(
        "GET",
        f"/v1/conversations/{openai_conversation_id}/items",
        params=params,
    )


async def delete_openai_conversation_item(
    openai_conversation_id: str,
    item_id: str,
) -> dict[str, Any]:
    return await _request_json(
        "DELETE",
        f"/v1/conversations/{openai_conversation_id}/items/{item_id}",
    )


async def create_openai_response(*, input: str | list[dict[str, Any]], model: str | None = None, conversation: str | dict[str, Any] | None = None, instructions: str | None = None, metadata: dict[str, Any] | None = None, stream: bool = False, **extra_body: Any) -> dict[str, Any]:
    selected_model = select_chat_model(model)
    if selected_model.startswith("openai:"):
        try:
            response = await http_client.request(
                "POST", _openai_url("responses"), headers=_openai_headers(),
                json={"model": selected_model.removeprefix("openai:"), "input": input, "instructions": instructions},
                timeout=settings.lite_llm_chat_timeout_seconds,
            )
            response.raise_for_status()
            return response.json()
        except HTTPError as exc:
            raise OpenAIRepositoryError("OpenAI response request failed") from exc
    messages: list[dict[str, str]] = []
    if instructions is not None:
        messages.append({"role": "system", "content": instructions})
    messages.extend([{"role": "user", "content": input}] if isinstance(input, str) else input)
    response = await _request_json("POST", "/chat/completions", json={"model": select_chat_model(model), "messages": messages, **extra_body})
    text = ""
    choices = response.get("choices")
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        message = choices[0].get("message")
        if isinstance(message, dict) and isinstance(message.get("content"), str):
            text = message["content"]
    return {"id": response.get("id", f"local-response-{uuid.uuid4()}"), "output_text": text}


async def retrieve_openai_response(response_id: str) -> dict[str, Any]:
    return await _request_json("GET", f"/v1/responses/{response_id}")


async def cancel_openai_response(response_id: str) -> dict[str, Any]:
    return await _request_json("POST", f"/v1/responses/{response_id}/cancel")


async def delete_openai_response(response_id: str) -> dict[str, Any]:
    return await _request_json("DELETE", f"/v1/responses/{response_id}")


async def stream_openai_response(*, input: str | list[dict[str, Any]], model: str | None = None, conversation: str | dict[str, Any] | None = None, instructions: str | None = None, metadata: dict[str, Any] | None = None, **extra_body: Any) -> AsyncIterator[str]:
    selected_model = select_chat_model(model)
    if selected_model.startswith("openai:"):
        try:
            async with http_client.stream(
                "POST", _openai_url("responses"), headers=_openai_headers(),
                json={"model": selected_model.removeprefix("openai:"), "input": input, "instructions": instructions, "stream": True},
                timeout=settings.lite_llm_chat_timeout_seconds,
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if line:
                        yield line
        except HTTPError as exc:
            raise OpenAIRepositoryError("OpenAI streaming request failed") from exc
        return
    messages: list[dict[str, str]] = []
    if instructions is not None:
        messages.append({"role": "system", "content": instructions})
    messages.extend([{"role": "user", "content": input}] if isinstance(input, str) else input)
    body = {"model": select_chat_model(model), "messages": messages, "stream": True, **extra_body}
    try:
        async with http_client.stream(
            "POST", _url("/chat/completions"), headers=_headers(), json=body,
            timeout=settings.lite_llm_chat_timeout_seconds,
        ) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if line:
                    yield line
    except HTTPError as exc:
        raise OpenAIRepositoryError("OpenAI streaming request failed") from exc


@dataclass
class OpenAIStreamEvent:
    event_type: str
    text: str = ""
    response_id: str | None = None


async def stream_openai_response_text(
    *,
    input: str | list[dict[str, Any]],
    model: str | None = None,
    conversation: str | dict[str, Any] | None = None,
    instructions: str | None = None,
    metadata: dict[str, Any] | None = None,
    **extra_body: Any,
) -> AsyncIterator[OpenAIStreamEvent]:
    async for line in stream_openai_response(
        input=input,
        model=model,
        conversation=conversation,
        instructions=instructions,
        metadata=metadata,
        **extra_body,
    ):
        if not line.startswith("data: "):
            continue

        data = line.removeprefix("data: ").strip()
        if data == "[DONE]":
            break

        try:
            event = json.loads(data)
        except json.JSONDecodeError:
            continue

        event_type = event.get("type")
        choices = event.get("choices")
        if isinstance(choices, list) and choices and isinstance(choices[0], dict):
            delta = choices[0].get("delta")
            if isinstance(delta, dict) and isinstance(delta.get("content"), str):
                yield OpenAIStreamEvent(event_type="delta", text=delta["content"])
            continue
        if event_type == "response.output_text.delta":
            delta = event.get("delta")
            if isinstance(delta, str):
                yield OpenAIStreamEvent(event_type="delta", text=delta)
        elif event_type == "response.completed":
            response = event.get("response")
            response_id = None
            response_text = ""
            if isinstance(response, dict):
                value = response.get("id")
                response_id = value if isinstance(value, str) else None
                response_text = get_response_output_text(response)
            yield OpenAIStreamEvent(
                event_type="completed",
                text=response_text,
                response_id=response_id,
            )
        elif event_type == "response.failed":
            error = event.get("error")
            if isinstance(error, dict):
                message = error.get("message")
                if isinstance(message, str):
                    raise OpenAIRepositoryError(message)
            raise OpenAIRepositoryError("OpenAI response stream failed")


def get_response_output_text(response: dict[str, Any]) -> str:
    output_text = response.get("output_text")
    if isinstance(output_text, str):
        return output_text

    text_parts: list[str] = []
    for output_item in response.get("output", []):
        if not isinstance(output_item, dict):
            continue

        for content_item in output_item.get("content", []):
            if not isinstance(content_item, dict):
                continue

            text = content_item.get("text")
            if isinstance(text, str):
                text_parts.append(text)

    return "".join(text_parts)


async def create_llm_embedding(text: str, model: str | None = None) -> list[float]:
    from repositories.model_repository import create_embedding

    return await create_embedding(text, model)
