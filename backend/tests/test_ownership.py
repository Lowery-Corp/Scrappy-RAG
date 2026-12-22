import unittest
import uuid
from unittest.mock import AsyncMock

from core.errors import OwnershipError
from repositories.ownership import require_file_exists, require_owned_file


class OwnershipRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_require_owned_file_rejects_foreign_or_missing_file(self) -> None:
        session = AsyncMock()
        session.scalar.return_value = None

        with self.assertRaises(OwnershipError):
            await require_owned_file(session, uuid.uuid4(), uuid.uuid4())

    async def test_require_file_exists_rejects_missing_parent(self) -> None:
        session = AsyncMock()
        session.scalar.return_value = None

        with self.assertRaises(OwnershipError):
            await require_file_exists(session, uuid.uuid4())


if __name__ == "__main__":
    unittest.main()
