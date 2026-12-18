import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi import status

from app.api.v1 import notifications as notifications_api
from app.api.v1.notifications import get_notification_sender
from app.core.database import get_db_session
from app.dependencies.auth import CurrentUser, get_current_user
from app.main import app
from app.services.notification_sender import DeliveryResult

BASE = "/api/v1/notifications"
USER = CurrentUser(id=uuid.uuid4(), email=None, username="Kris")


@pytest.fixture
def session():
    fake = MagicMock()
    fake.get = AsyncMock(return_value=None)
    fake.execute = AsyncMock(return_value=SimpleNamespace(rowcount=0))
    fake.commit = AsyncMock()
    return fake


@pytest.fixture
def sender():
    fake = MagicMock()
    fake.send_to_user = AsyncMock(return_value=DeliveryResult())
    return fake


@pytest.fixture(autouse=True)
def overrides(session, sender):
    async def fake_db():
        yield session

    app.dependency_overrides[get_current_user] = lambda: USER
    app.dependency_overrides[get_db_session] = fake_db
    app.dependency_overrides[get_notification_sender] = lambda: sender
    yield
    app.dependency_overrides.clear()


async def call(method: str, path: str, **kwargs) -> httpx.Response:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.request(method, f"{BASE}{path}", **kwargs)


async def test_routes_require_sign_in():
    app.dependency_overrides.pop(get_current_user)

    response = await call("GET", "/preferences")

    assert response.status_code in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)


async def test_preferences_default_when_never_saved():
    response = await call("GET", "/preferences")

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {
        "daily_reminder_enabled": False,
        "reminder_time": "20:00",
        "timezone": None,
    }


@pytest.mark.parametrize(
    "body",
    [{"reminderTime": "20:00"}, {"reminder_time": "24:00"}, {"daily_reminder_enabled": "yes"}],
)
async def test_invalid_preferences_are_rejected(body, session):
    response = await call("PATCH", "/preferences", json=body)

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    session.execute.assert_not_awaited()


async def test_subscription_to_unknown_host_is_rejected(session):
    body = {"endpoint": "https://evil.com/x", "keys": {"p256dh": "k", "auth": "a"}}

    response = await call("POST", "/subscriptions", json=body)

    assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT
    session.execute.assert_not_awaited()


async def test_deleting_someone_elses_or_missing_subscription_is_404(session):
    response = await call("DELETE", f"/subscriptions/{uuid.uuid4()}")

    assert response.status_code == status.HTTP_404_NOT_FOUND
    session.commit.assert_not_awaited()


async def test_deleting_own_subscription(session):
    session.execute.return_value = SimpleNamespace(rowcount=1)

    response = await call("DELETE", f"/subscriptions/{uuid.uuid4()}")

    assert response.status_code == status.HTTP_204_NO_CONTENT
    session.commit.assert_awaited_once()


async def test_test_push_without_devices_is_409(sender):
    response = await call("POST", "/test")

    assert response.status_code == status.HTTP_409_CONFLICT
    assert sender.send_to_user.await_args.args[1] == USER.id


async def test_test_push_reports_delivery(sender):
    sender.send_to_user.return_value = DeliveryResult(sent=1, removed=1)

    response = await call("POST", "/test")

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {"sent": 1, "removed": 1, "failed": 0}


async def test_test_push_without_vapid_config_is_503(monkeypatch):
    app.dependency_overrides.pop(get_notification_sender)
    monkeypatch.setattr(
        notifications_api,
        "get_settings",
        lambda: SimpleNamespace(vapid_private_key=None, vapid_subject=None),
    )

    response = await call("POST", "/test")

    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
