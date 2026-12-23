from core.config import settings

EMBEDDING_MODEL_ALIASES = {
    "text-embedding-qwen3-embedding-0.6b": "qwen3-embedding-0.6b",
    "text-embedding-nomic-embed-text-v1.5": "nomic-embed-text-v1.5",
}


def canonical_embedding_model(model: str) -> str:
    return EMBEDDING_MODEL_ALIASES.get(model, model)


def is_embedding_model(model: str) -> bool:
    return "embedding" in model.lower() or "embed-text" in model.lower()


def is_chat_model(model: str) -> bool:
    return bool(model) and not is_embedding_model(model) and not model.lower().startswith("phonon-")


def select_chat_model(model: str | None) -> str:
    selected = model or settings.lite_llm_chat_model
    if not is_chat_model(selected):
        raise ValueError("Unsupported chat model")
    return selected


def select_embedding_model(model: str | None) -> str:
    selected = model or settings.lite_llm_embedding_model
    if not selected or not is_embedding_model(selected):
        raise ValueError("Unsupported embedding model")
    return selected
