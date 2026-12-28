from datetime import datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi import status

from app.api.v1 import internal as internal_api
from app.api.v1 import notifications as notifications_api
from app.api.v1.notifications import get_notification_sender
from app.core.database import get_db_session
from app.main import app
from app.services.daily_reminders import ReminderRunResult

URL = "/api/v1/internal/reminders/run"
SECRET = "test-cron-secret"
RESULT = ReminderRunResult(candidates=4, due=2, sent=1, failed=0, skipped=1)


@pytest.fixture
def run(monkeypatch):
    fake = AsyncMock(return_value=RESULT)
    monkeypatch.setattr(internal_api, "run_due_reminders", fake)
    return fake


@pytest.fixture
def secret(monkeypatch):
    """Sets the cron_secret setting the endpoint sees; returns a setter for other values."""

    def set_secret(value):
        monkeypatch.setattr(
            internal_api, "get_settings", lambda: SimpleNamespace(cron_secret=value)
        )

    set_secret(SECRET)
    return set_secret


@pytest.fixture(autouse=True)
def overrides(run, secret):
    async def fake_db():
        yield MagicMock()

    app.dependency_overrides[get_db_session] = fake_db
    app.dependency_overrides[get_notification_sender] = lambda: MagicMock()
    yield
    app.dependency_overrides.clear()


async def call(method: str = "POST", headers: dict | None = None) -> httpx.Response:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.request(method, URL, headers=headers or {})


async def test_disabled_without_secret_setting(secret, run):
    secret(None)

    response = await call(headers={"X-Cron-Secret": SECRET})

    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert response.json()["detail"] == "Reminder job is not configured"
    run.assert_not_awaited()


async def test_empty_secret_setting_is_disabled(secret, run):
    secret("")

    response = await call(headers={"X-Cron-Secret": ""})

    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    run.assert_not_awaited()


async def test_missing_header_is_401(run):
    response = await call()

    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    run.assert_not_awaited()


async def test_wrong_secret_is_401(run):
    response = await call(headers={"X-Cron-Secret": "wrong"})

    assert response.status_code == status.HTTP_401_UNAUTHORIZED
    run.assert_not_awaited()


async def test_non_ascii_header_is_401_not_500(run):
    response = await call(headers={"X-Cron-Secret": "zażółć".encode()})

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


async def test_runs_and_returns_counts(run):
    response = await call(headers={"X-Cron-Secret": SECRET})

    assert response.status_code == status.HTTP_200_OK
    assert response.json() == {
        "candidates": 4,
        "due": 2,
        "sent": 1,
        "failed": 0,
        "skipped": 1,
    }
    run.assert_awaited_once()
    now = run.await_args.args[2]
    assert isinstance(now, datetime)
    assert now.utcoffset() is not None and now.utcoffset().total_seconds() == 0


async def test_get_not_allowed():
    response = await call("GET", headers={"X-Cron-Secret": SECRET})

    assert response.status_code == status.HTTP_405_METHOD_NOT_ALLOWED


def test_hidden_from_openapi():
    assert URL not in app.openapi()["paths"]


async def test_wrong_secret_without_vapid_is_401(monkeypatch):
    app.dependency_overrides.pop(get_notification_sender)
    monkeypatch.setattr(
        notifications_api,
        "get_settings",
        lambda: SimpleNamespace(vapid_private_key=None, vapid_subject=None),
    )

    response = await call(headers={"X-Cron-Secret": "wrong"})

    assert response.status_code == status.HTTP_401_UNAUTHORIZED


async def test_right_secret_without_vapid_is_503(monkeypatch, run):
    app.dependency_overrides.pop(get_notification_sender)
    monkeypatch.setattr(
        notifications_api,
        "get_settings",
        lambda: SimpleNamespace(vapid_private_key=None, vapid_subject=None),
    )

    response = await call(headers={"X-Cron-Secret": SECRET})

    assert response.status_code == status.HTTP_503_SERVICE_UNAVAILABLE
    assert response.json()["detail"] == "Push notifications are not configured"
    run.assert_not_awaited()
