from collections.abc import Sequence
from math import isfinite


def validate_nonnegative_integer(value: int, field_name: str) -> int:
    if value < 0:
        raise ValueError(f"{field_name} must be non-negative")
    return value


def validate_vector_dimensions(
    value: Sequence[float],
) -> list[float]:
    if not 1 <= len(value) <= 16000:
        raise ValueError("embedding must contain between 1 and 16000 dimensions")
    if any(not isfinite(component) for component in value):
        raise ValueError("embedding components must be finite numbers")
    return list(value)
