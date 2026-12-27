import asyncio
from unittest.mock import AsyncMock, Mock, patch

from repositories.auth import login_user


def test_user_login_does_not_use_internal_auth_mode():
    response = Mock()
    response.json.return_value = {"token": "session-token"}
    response.raise_for_status.return_value = None

    async def run():
        with (
            patch("repositories.auth.settings.auth_api_url", "http://auth-service:8000"),
            patch("repositories.auth.http_client.post", new=AsyncMock(return_value=response)) as post,
        ):
            token = await login_user("user@example.com", "password")
        assert token == "session-token"
        post.assert_awaited_once_with(
            "http://auth-service:8000/api/v1/auth/login",
            json={"email": "user@example.com", "password": "password"}
        )

    asyncio.run(run())


def test_user_session_response_accepts_vaults_token_field():
    import asyncio
    from unittest.mock import AsyncMock, Mock, patch
    from repositories.auth import get_user_from_token

    response = Mock()
    response.json.return_value = {
        "id": "dc8805dd-a710-4bf2-8c11-75af04ea52ef",
        "username": "user@example.com",
        "is_admin": False,
        "token": "session-token",
    }
    response.raise_for_status.return_value = None

    async def run():
        with patch("repositories.auth.http_client.get", new=AsyncMock(return_value=response)):
            user = await get_user_from_token("session-token")
        assert user is not None
        assert str(user.id) == "dc8805dd-a710-4bf2-8c11-75af04ea52ef"
        assert user.username == "user@example.com"

    asyncio.run(run())
