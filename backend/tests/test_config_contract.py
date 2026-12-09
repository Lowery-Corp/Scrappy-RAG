import os
import unittest
from unittest.mock import patch

from core.config import Settings


class SettingsContractTests(unittest.TestCase):
    def test_ignores_legacy_celery_and_rabbitmq_environment(self):
        values = {
            "database_url": "postgresql+asyncpg://user:pass@db/app",
            "redis_url": "redis://cache:6379/0",
            "auth_api_url": "http://auth:8000",
            "offload_api_url": "http://worker:8001",
            "minio_api_url": "http://minio:9000",
            "minio_root_user": "user",
            "minio_root_password": "pass",
            "minio_secure": "false",
            "internal_api_username": "internal",
            "internal_api_password": "pass",
            "cookie_key": "session",
            "scrappys_api_key": "key",
            "allowed_origins": '["http://localhost"]',
            "celery_broker_url": "amqp://legacy",
            "celery_result_backend": "rpc://",
            "rabbitmq_default_user": "legacy",
            "rabbitmq_default_pass": "legacy",
        }
        with patch.dict(os.environ, values, clear=False):
            settings = Settings(_env_file=None)

        self.assertEqual(settings.offload_api_url, "http://worker:8001")


if __name__ == "__main__":
    unittest.main()
