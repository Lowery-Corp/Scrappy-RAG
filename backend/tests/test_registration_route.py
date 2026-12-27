"""Contract tests for Scrappy's registration route, with external services mocked."""

import uuid
from unittest.mock import AsyncMock, patch

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Request, RequestError

from api.v1.endpoints import auth
from core.errors import ResourceProvisioningError
from db.dependencies import get_session


@pytest_asyncio.fixture
async def registration():
    app = FastAPI()
    app.include_router(auth.router, prefix="/api/v1/auth")
    session = AsyncMock()

    async def get_fake_session():
        yield session

    app.dependency_overrides[get_session] = get_fake_session
    with (
        patch.object(auth, "register_user", new_callable=AsyncMock) as register_user,
        patch.object(auth, "create_user_resources", new_callable=AsyncMock) as create_resources,
    ):
        async with AsyncClient(
            transport=ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://scrappy.test",
        ) as client:
            yield client, session, register_user, create_resources


@pytest.mark.asyncio
async def test_registration_creates_resources_and_preserves_password(registration):
    client, session, register_user, create_resources = registration
    user_id = uuid.uuid4()
    register_user.return_value = {"ok": True, "user_id": str(user_id)}

    response = await client.post("/api/v1/auth/register", json={
        "username": "  Person@Example.com  ", "password": " ééééééé1! ",
    })

    assert response.status_code == 200
    assert response.json() == {"ok": True, "message": "User created successfully"}
    register_user.assert_awaited_once_with(email="person@example.com", password=" ééééééé1! ")
    create_resources.assert_awaited_once_with(user_id=user_id, session=session)


@pytest.mark.asyncio
async def test_registration_conflict_does_not_create_resources(registration):
    client, _, register_user, create_resources = registration
    register_user.return_value = {"ok": False, "error": "Account already exists"}

    response = await client.post("/api/v1/auth/register", json={
        "username": "person@example.com", "password": "Pass123!",
    })

    assert response.status_code == 409
    assert response.json() == {"ok": False, "message": "Account already exists"}
    create_resources.assert_not_awaited()


@pytest.mark.asyncio
async def test_registration_dependency_failure_returns_502(registration):
    client, _, register_user, create_resources = registration
    register_user.side_effect = RequestError("unavailable", request=Request("POST", "http://auth-service/users/create"))

    response = await client.post("/api/v1/auth/register", json={
        "username": "person@example.com", "password": "Pass123!",
    })

    assert response.status_code == 502
    assert response.json() == {"ok": False, "message": "Authentication service unavailable"}
    create_resources.assert_not_awaited()


@pytest.mark.asyncio
async def test_registration_resource_failure_returns_502(registration):
    client, _, register_user, create_resources = registration
    register_user.return_value = {"ok": True, "user_id": str(uuid.uuid4())}
    create_resources.side_effect = ResourceProvisioningError("bucket unavailable")

    response = await client.post("/api/v1/auth/register", json={
        "username": "person@example.com", "password": "Pass123!",
    })

    assert response.status_code == 502
    assert response.json() == {"ok": False, "message": "User created but user resources were not created"}


@pytest.mark.parametrize("username,password", [
    ("not-an-email", "Pass123!"),
    ("person@example.com", "short1!"),
    ("person@example.com", "Password!"),
    ("person@example.com", "Password1"),
    ("person@example.com", "12345678!"),
    ("person@example.com", "Password²!"),
    (42, "Pass123!"),
    ("person@example.com", None),
    ("person@example.com", 12345678),
])
@pytest.mark.asyncio
async def test_registration_rejects_invalid_input_before_side_effects(registration, username, password):
    client, _, register_user, create_resources = registration

    response = await client.post("/api/v1/auth/register", json={
        "username": username, "password": password,
    })

    assert response.status_code == 422
    register_user.assert_not_awaited()
    create_resources.assert_not_awaited()


@pytest.mark.asyncio
async def test_registration_rejects_malformed_success_response(registration):
    client, _, register_user, create_resources = registration
    register_user.return_value = {"ok": True, "user_id": "not-a-uuid"}

    response = await client.post("/api/v1/auth/register", json={
        "username": "person@example.com", "password": "Pass123!",
    })

    assert response.status_code == 502
    assert response.json() == {"ok": False, "message": "Authentication service returned an invalid user"}
    create_resources.assert_not_awaited()
