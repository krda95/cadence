from datetime import time
from typing import Protocol
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import Insert, insert

from app.models.notification import NotificationPreferences, PushSubscription
from app.models.profile import Profile
from app.schemas.notifications import (
    PreferencesResponse,
    PreferencesUpdate,
    SubscriptionCreate,
)

# Same values as the server defaults in the migration; returned before the row exists.
DEFAULT_PREFERENCES = PreferencesResponse(
    daily_reminder_enabled=False,
    reminder_time="20:00",
    timezone=None,
)


class _PreferencesRow(Protocol):
    daily_reminder_enabled: bool
    reminder_time: time
    timezone: str | None


def build_ensure_profile_statement(user_id: UUID, display_name: str | None) -> Insert:
    """Creates the profile row the notification tables point to, if it does not exist yet."""
    return (
        insert(Profile)
        .values(id=user_id, display_name=display_name)
        .on_conflict_do_nothing(index_elements=[Profile.id])
    )


def build_preferences_upsert(
    user_id: UUID,
    update: PreferencesUpdate,
    timezone: str | None,
) -> Insert:
    """Creates the row with defaults or changes only the fields that were sent.

    A missing timezone (no or invalid X-Timezone header) never overwrites the stored one.
    """
    values: dict[str, object] = {"user_id": user_id}

    if update.daily_reminder_enabled is not None:
        values["daily_reminder_enabled"] = update.daily_reminder_enabled
    if update.reminder_time is not None:
        values["reminder_time"] = update.reminder_time
    if timezone is not None:
        values["timezone"] = timezone

    statement = insert(NotificationPreferences).values(**values)

    changed = {name: statement.excluded[name] for name in values if name != "user_id"}

    return (
        statement.on_conflict_do_update(
            index_elements=[NotificationPreferences.user_id],
            # Set explicitly: the model's onupdate does not run for INSERT ... ON CONFLICT.
            set_={**changed, "updated_at": func.now()},
        )
        .returning(NotificationPreferences)
        # A row already loaded in this session would otherwise keep its old values.
        .execution_options(populate_existing=True)
    )


def build_subscription_upsert(
    user_id: UUID, subscription: SubscriptionCreate
) -> Insert:
    """Registers a device; the same endpoint (browser) moves to the account that sent it."""
    statement = insert(PushSubscription).values(
        user_id=user_id,
        endpoint=subscription.endpoint,
        p256dh=subscription.keys.p256dh,
        auth=subscription.keys.auth,
    )

    return statement.on_conflict_do_update(
        index_elements=[PushSubscription.endpoint],
        set_={
            "user_id": statement.excluded.user_id,
            "p256dh": statement.excluded.p256dh,
            "auth": statement.excluded.auth,
            "updated_at": func.now(),
        },
    ).returning(PushSubscription.id)


def to_preferences_response(row: _PreferencesRow | None) -> PreferencesResponse:
    if row is None:
        return DEFAULT_PREFERENCES

    return PreferencesResponse(
        daily_reminder_enabled=row.daily_reminder_enabled,
        reminder_time=row.reminder_time.strftime("%H:%M"),
        timezone=row.timezone,
    )
