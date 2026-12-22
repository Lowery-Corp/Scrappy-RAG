from datetime import datetime, timezone
from uuid import uuid4

import pytest

from schemas.user_file import UserFileRead


@pytest.mark.parametrize(
    ("stored", "visible"),
    [
        ("uploaded", "uploaded"),
        ("pending", "processing"),
        ("queued", "processing"),
        ("processing", "processing"),
        ("running", "processing"),
        ("cancellation_requested", "processing"),
        ("chunking", "processing"),
        ("embedding", "processing"),
        ("succeeded", "complete"),
        ("dispatch_failed", "failed"),
        ("cancelled", "failed"),
        ("chunked", "complete"),
        ("ready", "complete"),
        ("complete", "complete"),
        ("error", "failed"),
        ("failed", "failed"),
    ],
)
def test_user_file_api_normalizes_internal_processing_status(stored, visible):
    file = UserFileRead(
        file_id=uuid4(),
        user_id=uuid4(),
        storage_key="home/document.pdf",
        mime_type="application/pdf",
        file_size_bytes=1,
        status=stored,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )
    assert file.status == visible
