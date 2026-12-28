import re
from datetime import time
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

# The backend POSTs to the subscription endpoint, so only real push services are accepted
# (otherwise a user could make our server send requests to any URL: SSRF).
ALLOWED_PUSH_HOSTS = frozenset(
    {"fcm.googleapis.com", "updates.push.services.mozilla.com"}
)
ALLOWED_PUSH_HOST_SUFFIXES = (".push.apple.com", ".notify.windows.com")

_HH_MM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def is_allowed_push_endpoint(url: str) -> bool:
    try:
        parts = urlsplit(url)
    except ValueError:
        return False

    if parts.scheme != "https" or parts.username or parts.password:
        return False

    host = parts.hostname or ""
    return host in ALLOWED_PUSH_HOSTS or host.endswith(ALLOWED_PUSH_HOST_SUFFIXES)


class PreferencesResponse(BaseModel):
    daily_reminder_enabled: bool
    reminder_time: str  # "HH:MM", the format <input type="time"> uses
    timezone: str | None


class PreferencesUpdate(BaseModel):
    """Partial update: a missing field means "keep the current value"."""

    model_config = ConfigDict(extra="forbid")

    daily_reminder_enabled: StrictBool | None = None
    reminder_time: time | None = None

    @field_validator("reminder_time", mode="before")
    @classmethod
    def reminder_time_must_be_hh_mm(cls, value: object) -> time:
        # Runs only when the field is sent; explicit null is rejected (the time cannot be cleared).
        if not isinstance(value, str) or not _HH_MM.match(value):
            raise ValueError("reminder_time must be HH:MM")
        return time.fromisoformat(value)


class SubscriptionKeys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=255)
    auth: str = Field(min_length=1, max_length=255)


class SubscriptionCreate(BaseModel):
    """Body = PushSubscription.toJSON() from the browser; unknown fields are ignored."""

    endpoint: str = Field(max_length=2048)
    expiration_time: int | None = Field(default=None, alias="expirationTime")
    keys: SubscriptionKeys

    @field_validator("endpoint")
    @classmethod
    def endpoint_must_be_known_push_service(cls, value: str) -> str:
        if not is_allowed_push_endpoint(value):
            raise ValueError("endpoint is not a supported push service")
        return value


class SubscriptionCreated(BaseModel):
    id: UUID


class PushTestResult(BaseModel):
    sent: int
    removed: int
    failed: int


class ReminderRunResponse(BaseModel):
    """Counts of one reminder run; shown in the scheduler's execution history."""

    candidates: int
    due: int
    sent: int
    failed: int
    skipped: int
