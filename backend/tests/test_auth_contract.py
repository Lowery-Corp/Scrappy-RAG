import unittest
from unittest.mock import AsyncMock, Mock, patch
from uuid import UUID

from repositories.auth import get_user_from_token, login_user, login_user_with_profile


class AuthContractTests(unittest.IsolatedAsyncioTestCase):
    @patch("repositories.auth.settings.auth_api_url", "http://auth-service:8000")
    async def test_login_uses_vaults_application_contract(self) -> None:
        response = Mock()
        response.json.return_value = {"token": "session-token"}
        response.raise_for_status.return_value = None

        with patch(
            "repositories.auth.http_client.post",
            new=AsyncMock(return_value=response),
        ) as post:
            token = await login_user("user@example.com", "password")

        self.assertEqual(token, "session-token")
        post.assert_awaited_once_with(
            "http://auth-service:8000/api/v1/auth/login",
            json={"email": "user@example.com", "password": "password"},
        )

    @patch("repositories.auth.settings.auth_api_url", "http://auth-service:8000")
    async def test_login_returns_validated_profile_without_follow_up_lookup(self) -> None:
        response = Mock()
        response.json.return_value = {
            "id": "dc8805dd-a710-4bf2-8c11-75af04ea52ef",
            "username": "user@example.com",
            "is_admin": False,
            "token": "session-token",
        }
        response.raise_for_status.return_value = None

        with patch(
            "repositories.auth.http_client.post",
            new=AsyncMock(return_value=response),
        ) as post:
            token, user = await login_user_with_profile("user@example.com", "password")

        self.assertEqual(token, "session-token")
        self.assertEqual(user.username, "user@example.com")
        self.assertFalse(user.is_admin)
        post.assert_awaited_once_with(
            "http://auth-service:8000/api/v1/auth/login",
            json={"email": "user@example.com", "password": "password"},
        )

    async def test_current_user_sends_both_supported_token_headers(self) -> None:
        response = Mock()
        response.json.return_value = {
            "id": "dc8805dd-a710-4bf2-8c11-75af04ea52ef",
            "username": "user@example.com",
            "is_admin": False,
            "token": "session-token",
        }
        response.raise_for_status.return_value = None

        with patch(
            "repositories.auth.settings.auth_api_url",
            "http://auth-service:8000",
        ), patch(
            "repositories.auth.http_client.get",
            new=AsyncMock(return_value=response),
        ) as get:
            user = await get_user_from_token("session-token")

        self.assertIsNotNone(user)
        get.assert_awaited_once_with(
            "http://auth-service:8000/api/v1/auth/me",
            headers={
                "Authorization": "Bearer session-token",
                "token": "session-token",
            },
        )

    @patch("repositories.auth.settings.auth_api_url", "http://auth-service:8000")
    async def test_current_user_rejects_malformed_auth_response(self) -> None:
        response = Mock()
        response.json.return_value = {
            "id": "not-a-uuid",
            "username": "user@example.com",
            "is_admin": "not-a-bool",
        }
        response.raise_for_status.return_value = None

        with patch(
            "repositories.auth.http_client.get",
            new=AsyncMock(return_value=response),
        ):
            user = await get_user_from_token("session-token")

        self.assertIsNone(user)

        response = Mock()
        response.json.return_value = {
            "id": "dc8805dd-a710-4bf2-8c11-75af04ea52ef",
            "username": "user@example.com",
            "is_admin": False,
        }
        response.raise_for_status.return_value = None

        with patch(
            "repositories.auth.http_client.get",
            new=AsyncMock(return_value=response),
        ) as get:
            user = await get_user_from_token("session-token")

        self.assertIsNotNone(user)
        assert user is not None
        self.assertEqual(user.id, UUID("dc8805dd-a710-4bf2-8c11-75af04ea52ef"))
        get.assert_awaited_once_with(
            "http://auth-service:8000/api/v1/auth/me",
            headers={
                "Authorization": "Bearer session-token",
                "token": "session-token",
            },
        )


if __name__ == "__main__":
    unittest.main()
