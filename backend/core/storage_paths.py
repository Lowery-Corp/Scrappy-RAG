import re


_WINDOWS_ABSOLUTE_PATH = re.compile(r"^[A-Za-z]:/")


def normalize_user_storage_path(path: str, *, allow_empty: bool = False) -> str:
    if not isinstance(path, str):
        raise ValueError("Storage path must be a string")

    normalized = path.replace("\\", "/").strip()
    if _WINDOWS_ABSOLUTE_PATH.match(normalized):
        raise ValueError("Invalid storage path")

    parts = [part for part in normalized.split("/") if part not in ("", ".")]
    if any(part == ".." for part in parts):
        raise ValueError("Invalid storage path")

    result = "/".join(parts)
    if not result:
        if allow_empty:
            return ""
        raise ValueError("Storage path cannot be empty")

    if not (result == "home" or result.startswith("home/")):
        raise ValueError("Storage path must remain under home/")

    return result
