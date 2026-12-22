from collections.abc import Set


_ALLOWED_TRANSITIONS: dict[str, Set[str]] = {
    "pending": {"pending", "queued", "dispatch_failed", "failed", "cancelled"},
    "queued": {"queued", "running", "pending", "failed", "cancelled"},
    "running": {"running", "chunked", "processing", "complete", "succeeded", "failed", "cancelled"},
    "processing": {"processing", "chunked", "complete", "succeeded", "failed", "cancelled"},
    "chunked": {"chunked", "embedding", "complete", "succeeded", "failed"},
    "embedding": {"embedding", "complete", "succeeded", "failed"},
    "dispatch_failed": {"dispatch_failed", "pending", "failed", "cancelled"},
    "failed": {"failed", "pending", "cancelled"},
    "cancelled": {"cancelled", "pending"},
    "complete": {"complete"},
    "succeeded": {"succeeded"},
}


def validate_file_job_transition(current: str, requested: str) -> str:
    allowed = _ALLOWED_TRANSITIONS.get(current)
    if allowed is None or requested not in allowed:
        raise ValueError(f"Invalid file job transition: {current} -> {requested}")
    return requested
