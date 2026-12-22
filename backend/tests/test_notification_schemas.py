from datetime import time

import pytest
from pydantic import ValidationError

from app.schemas.notifications import (
    PreferencesUpdate,
    SubscriptionCreate,
    is_allowed_push_endpoint,
)

# Shape of a real PushSubscription.toJSON() from Chrome.
BROWSER_SUBSCRIPTION = {
    "endpoint": "https://fcm.googleapis.com/fcm/send/dX9kExample:APA91bExample",
    "expirationTime": None,
    "keys": {
        "p256dh": "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM",
        "auth": "tBHItJI5svbpez7KI4CCXg",
    },
}


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("20:00", time(20, 0)), ("07:05", time(7, 5)), ("00:00", time(0, 0)), ("23:59", time(23, 59))],
)
def test_preferences_update_parses_hh_mm(raw, expected):
    assert PreferencesUpdate(reminder_time=raw).reminder_time == expected


@pytest.mark.parametrize("raw", ["24:00", "7:5", "7:05", "20:00:00", "20:60", "", 72000, None])
def test_preferences_update_rejects_other_time_formats(raw):
    with pytest.raises(ValidationError):
        PreferencesUpdate.model_validate({"reminder_time": raw})


def test_preferences_update_rejects_non_bool_enabled():
    with pytest.raises(ValidationError):
        PreferencesUpdate.model_validate({"daily_reminder_enabled": "true"})


def test_preferences_update_rejects_unknown_fields():
    with pytest.raises(ValidationError):
        PreferencesUpdate.model_validate({"reminderTime": "20:00"})


def test_preferences_update_empty_body_changes_nothing():
    update = PreferencesUpdate.model_validate({})

    assert update.daily_reminder_enabled is None
    assert update.reminder_time is None


@pytest.mark.parametrize(
    "url",
    [
        "https://fcm.googleapis.com/fcm/send/abc",
        "https://web.push.apple.com/QGuQyavXutnMH3ex",
        "https://updates.push.services.mozilla.com/wpush/v2/gAAAAABk",
        "https://wns2-db5p.notify.windows.com/w/?token=BQYAAAB",
    ],
)
def test_known_push_services_are_allowed(url):
    assert is_allowed_push_endpoint(url) is True


@pytest.mark.parametrize(
    "url",
    [
        "http://fcm.googleapis.com/fcm/send/abc",  # not https
        "https://evil.com/fcm/send/abc",
        "https://fcm.googleapis.com.evil.com/x",  # allowed host as a prefix
        "https://fcm.googleapis.com@evil.com/x",  # allowed host as user info
        "https://user:pass@fcm.googleapis.com/x",  # credentials in the URL
        "https://evilpush.apple.com/x",  # suffix without the dot
        "https://push.apple.com.evil.com/x",
        "https://notify.windows.com.evil.com/x",
        "https://localhost/x",
        "https://169.254.169.254/latest/meta-data",
        "not a url",
        "",
    ],
)
def test_other_endpoints_are_rejected(url):
    assert is_allowed_push_endpoint(url) is False


def test_subscription_accepts_browser_json():
    sub = SubscriptionCreate.model_validate(BROWSER_SUBSCRIPTION)

    assert sub.endpoint == BROWSER_SUBSCRIPTION["endpoint"]
    assert sub.keys.p256dh == BROWSER_SUBSCRIPTION["keys"]["p256dh"]
    assert sub.keys.auth == BROWSER_SUBSCRIPTION["keys"]["auth"]


def test_subscription_ignores_extra_browser_fields():
    SubscriptionCreate.model_validate({**BROWSER_SUBSCRIPTION, "somethingNew": 1})


@pytest.mark.parametrize("missing", ["p256dh", "auth"])
def test_subscription_requires_both_keys(missing):
    keys = {k: v for k, v in BROWSER_SUBSCRIPTION["keys"].items() if k != missing}

    with pytest.raises(ValidationError):
        SubscriptionCreate.model_validate({**BROWSER_SUBSCRIPTION, "keys": keys})


def test_subscription_rejects_empty_key():
    keys = {**BROWSER_SUBSCRIPTION["keys"], "auth": ""}

    with pytest.raises(ValidationError):
        SubscriptionCreate.model_validate({**BROWSER_SUBSCRIPTION, "keys": keys})


def test_subscription_rejects_disallowed_endpoint():
    with pytest.raises(ValidationError):
        SubscriptionCreate.model_validate({**BROWSER_SUBSCRIPTION, "endpoint": "https://evil.com/x"})


def test_subscription_rejects_oversized_endpoint():
    endpoint = "https://fcm.googleapis.com/fcm/send/" + "a" * 2048

    with pytest.raises(ValidationError):
        SubscriptionCreate.model_validate({**BROWSER_SUBSCRIPTION, "endpoint": endpoint})
