import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import aiohttp
import pytest
from pywebpush import WebPushException

from app.services.notification_sender import (
    DeliveryResult,
    NotificationSender,
    PushNotConfiguredError,
    build_push_payload,
)

PAYLOAD = {"notification": {"title": "T", "body": "B"}}


def make_subscription(name: str = "a", host: str = "fcm.googleapis.com"):
    return SimpleNamespace(
        id=uuid4(),
        endpoint=f"https://{host}/send/{name}",
        p256dh=f"p256dh-{name}",
        auth=f"auth-{name}",
    )


def make_session(subscriptions):
    session = MagicMock()
    result = MagicMock()
    result.scalars.return_value.all.return_value = subscriptions
    session.execute = AsyncMock(return_value=result)
    session.delete = AsyncMock()
    session.commit = AsyncMock()
    return session


def push_error(status_code: int | None) -> WebPushException:
    response = None if status_code is None else SimpleNamespace(status_code=status_code, text="")
    return WebPushException("push failed", response=response)


def make_sender(send) -> NotificationSender:
    return NotificationSender(private_key="private", subject="mailto:me@example.com", send=send)


# --- payload -----------------------------------------------------------------


def test_payload_opens_today_on_click():
    payload = build_push_payload("Title", "Body")

    notification = payload["notification"]
    assert notification["title"] == "Title"
    assert notification["body"] == "Body"
    assert notification["icon"] == "/icons/icon-192x192.png"
    assert notification["data"]["onActionClick"]["default"] == {
        "operation": "navigateLastFocusedOrOpen",
        "url": "/today",
    }


def test_payload_url_can_be_changed():
    payload = build_push_payload("T", "B", url="/settings")

    assert payload["notification"]["data"]["onActionClick"]["default"]["url"] == "/settings"


# --- configuration -------------------------------------------------------------


@pytest.mark.parametrize(
    ("private_key", "subject"),
    [(None, "mailto:me@example.com"), ("private", None), ("", "mailto:me@example.com")],
)
def test_from_settings_requires_key_and_subject(private_key, subject):
    settings = SimpleNamespace(vapid_private_key=private_key, vapid_subject=subject)

    with pytest.raises(PushNotConfiguredError):
        NotificationSender.from_settings(settings)


def test_from_settings_builds_sender():
    settings = SimpleNamespace(vapid_private_key="private", vapid_subject="mailto:me@example.com")

    assert isinstance(NotificationSender.from_settings(settings), NotificationSender)


# --- delivery --------------------------------------------------------------------


async def test_sends_encrypted_payload_to_subscription():
    send = AsyncMock()
    subscription = make_subscription()
    session = make_session([subscription])

    result = await make_sender(send).send_to_user(session, uuid4(), PAYLOAD)

    assert result == DeliveryResult(sent=1)
    kwargs = send.await_args.kwargs
    assert kwargs["subscription_info"] == {
        "endpoint": subscription.endpoint,
        "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
    }
    assert json.loads(kwargs["data"]) == PAYLOAD
    assert kwargs["vapid_private_key"] == "private"
    assert kwargs["vapid_claims"] == {"sub": "mailto:me@example.com"}
    session.delete.assert_not_awaited()


async def test_each_device_gets_its_own_claims():
    # pywebpush writes "aud" (the push service origin) into the claims dict it receives.
    # A shared dict would send Google's audience to Apple and get the push rejected.
    seen = []

    async def send(**kwargs):
        seen.append(kwargs["vapid_claims"])
        kwargs["vapid_claims"]["aud"] = kwargs["subscription_info"]["endpoint"]

    subscriptions = [make_subscription("a"), make_subscription("b", host="web.push.apple.com")]

    await make_sender(send).send_to_user(make_session(subscriptions), uuid4(), PAYLOAD)

    assert seen[0] is not seen[1]
    assert "aud" not in make_sender(send)._claims()


@pytest.mark.parametrize("status_code", [404, 410])
async def test_expired_subscription_is_removed(status_code):
    subscription = make_subscription()
    session = make_session([subscription])
    send = AsyncMock(side_effect=push_error(status_code))

    result = await make_sender(send).send_to_user(session, uuid4(), PAYLOAD)

    assert result == DeliveryResult(removed=1)
    session.delete.assert_awaited_once_with(subscription)
    session.commit.assert_awaited_once()


@pytest.mark.parametrize(
    "error",
    [push_error(500), push_error(403), push_error(None), aiohttp.ClientError(), TimeoutError()],
)
async def test_other_failures_keep_subscription(error):
    session = make_session([make_subscription()])
    send = AsyncMock(side_effect=error)

    result = await make_sender(send).send_to_user(session, uuid4(), PAYLOAD)

    assert result == DeliveryResult(failed=1)
    session.delete.assert_not_awaited()
    session.commit.assert_not_awaited()


async def test_one_dead_device_does_not_stop_the_others():
    dead, alive = make_subscription("dead"), make_subscription("alive")
    session = make_session([dead, alive])
    send = AsyncMock(side_effect=[push_error(410), None])

    result = await make_sender(send).send_to_user(session, uuid4(), PAYLOAD)

    assert result == DeliveryResult(sent=1, removed=1)
    session.delete.assert_awaited_once_with(dead)


async def test_user_without_devices_gets_nothing():
    send = AsyncMock()

    result = await make_sender(send).send_to_user(make_session([]), uuid4(), PAYLOAD)

    assert result == DeliveryResult()
    assert result.attempted == 0
    send.assert_not_awaited()
