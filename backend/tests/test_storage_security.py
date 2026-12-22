import unittest

from repositories.minio import _normalize_path


class StorageSecurityTests(unittest.TestCase):
    def test_rejects_absolute_paths(self) -> None:
        with self.assertRaises(ValueError):
            _normalize_path("/etc/passwd")

    def test_rejects_windows_absolute_paths(self) -> None:
        with self.assertRaises(ValueError):
            _normalize_path(r"C:\\Users\\john\\secret.txt")

    def test_rejects_empty_path(self) -> None:
        with self.assertRaises(ValueError):
            _normalize_path("/")

    def test_normalizes_safe_nested_path(self) -> None:
        self.assertEqual(_normalize_path("/home//docs/./report.pdf"), "home/docs/report.pdf")


if __name__ == "__main__":
    unittest.main()
