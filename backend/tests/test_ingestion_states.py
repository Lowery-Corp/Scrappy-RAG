import unittest

from core.ingestion_states import validate_file_job_transition


class IngestionStateTests(unittest.TestCase):
    def test_rejects_transition_from_complete_to_running(self) -> None:
        with self.assertRaises(ValueError):
            validate_file_job_transition("complete", "running")

    def test_allows_retry_from_failed_to_pending(self) -> None:
        self.assertEqual(validate_file_job_transition("failed", "pending"), "pending")

    def test_allows_pending_to_queued(self) -> None:
        self.assertEqual(validate_file_job_transition("pending", "queued"), "queued")


if __name__ == "__main__":
    unittest.main()
