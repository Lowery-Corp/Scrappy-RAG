from collections.abc import Sequence


def validate_nonnegative_integer(value: int, field_name: str) -> int:
    if value < 0:
        raise ValueError(f"{field_name} must be non-negative")
    return value


def validate_vector_dimensions(
    value: Sequence[float],
    dimensions: int = 1536,
) -> list[float]:
    if len(value) != dimensions:
        raise ValueError(f"embedding must contain exactly {dimensions} dimensions")
    return list(value)
