import unittest
import uuid

from pydantic import ValidationError

from schemas.file_chunk import FileChunkCreate, FileChunkUpdate
from schemas.file_job import FileJobUpdate
from schemas.user_file import UserFileUpdate


class SecurityContractTests(unittest.TestCase):
    def test_user_file_update_rejects_ownership_transfer(self) -> None:
        with self.assertRaises(ValidationError):
            UserFileUpdate.model_validate({"user_id": str(uuid.uuid4())})

    def test_file_chunk_update_rejects_relationship_transfer(self) -> None:
        with self.assertRaises(ValidationError):
            FileChunkUpdate.model_validate({"file_id": str(uuid.uuid4())})

    def test_file_job_update_rejects_negative_attempts(self) -> None:
        with self.assertRaises(ValidationError):
            FileJobUpdate.model_validate({"attempt_count": -1})

    def test_file_job_update_rejects_unknown_status(self) -> None:
        with self.assertRaises(ValidationError):
            FileJobUpdate.model_validate({"status": "forged"})

    def test_file_chunk_create_accepts_model_dimensions(self) -> None:
        chunk = FileChunkCreate(
            file_id=uuid.uuid4(), chunk_index=0, chunk_text="hello",
            embedding=[0.1] * 768, token_count=2,
        )
        self.assertEqual(len(chunk.embedding), 768)

    def test_file_chunk_create_rejects_empty_embedding(self) -> None:
        with self.assertRaises(ValidationError):
            FileChunkCreate(
                file_id=uuid.uuid4(),
                chunk_index=0,
                chunk_text="hello",
                embedding=[],
                token_count=2,
            )


if __name__ == "__main__":
    unittest.main()
