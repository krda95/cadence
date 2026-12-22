from datetime import time
from types import SimpleNamespace
from uuid import uuid4

from sqlalchemy.dialects import postgresql

from app.schemas.notifications import PreferencesUpdate, SubscriptionCreate
from app.services.notification_preferences import (
    DEFAULT_PREFERENCES,
    build_ensure_profile_statement,
    build_preferences_upsert,
    build_subscription_upsert,
    to_preferences_response,
)

SUBSCRIPTION = SubscriptionCreate.model_validate(
    {
        "endpoint": "https://fcm.googleapis.com/fcm/send/abc",
        "keys": {"p256dh": "BNc", "auth": "tBH"},
    }
)


def compile_sql(statement) -> str:
    return str(statement.compile(dialect=postgresql.dialect()))


def on_conflict_set(sql: str) -> str:
    """The part of the SQL that runs when the row already exists."""
    return sql.split("DO UPDATE SET", 1)[1].split("RETURNING", 1)[0]


def test_preferences_upsert_sets_only_given_fields():
    update = PreferencesUpdate(reminder_time="07:30")

    sql = compile_sql(build_preferences_upsert(uuid4(), update, "Europe/Warsaw"))

    assert "ON CONFLICT (user_id) DO UPDATE SET" in sql
    set_part = on_conflict_set(sql)
    assert "reminder_time" in set_part
    assert "timezone" in set_part
    assert "updated_at" in set_part
    assert "daily_reminder_enabled" not in set_part


def test_preferences_upsert_keeps_timezone_when_header_missing():
    update = PreferencesUpdate(daily_reminder_enabled=True)

    sql = compile_sql(build_preferences_upsert(uuid4(), update, None))

    set_part = on_conflict_set(sql)
    assert "daily_reminder_enabled" in set_part
    assert "timezone" not in set_part


def test_preferences_upsert_with_empty_update_still_creates_row():
    sql = compile_sql(build_preferences_upsert(uuid4(), PreferencesUpdate(), None))

    assert sql.startswith("INSERT INTO notification_preferences (user_id)")
    assert on_conflict_set(sql).strip() == "updated_at = now()"


def test_preferences_upsert_returns_row():
    sql = compile_sql(build_preferences_upsert(uuid4(), PreferencesUpdate(), None))

    assert "RETURNING notification_preferences.user_id" in sql


def test_preferences_upsert_refreshes_already_loaded_row():
    # Without it the session's identity map hands back the old object, not the RETURNING values.
    statement = build_preferences_upsert(uuid4(), PreferencesUpdate(), None)

    assert statement.get_execution_options().get("populate_existing") is True


def test_subscription_upsert_moves_owner_and_refreshes_keys():
    sql = compile_sql(build_subscription_upsert(uuid4(), SUBSCRIPTION))

    assert "ON CONFLICT (endpoint) DO UPDATE SET" in sql
    set_part = on_conflict_set(sql)
    for column in ("user_id", "p256dh", "auth", "updated_at"):
        assert column in set_part
    assert "RETURNING push_subscriptions.id" in sql


def test_ensure_profile_does_nothing_when_profile_exists():
    sql = compile_sql(build_ensure_profile_statement(uuid4(), "Kris"))

    assert sql.startswith("INSERT INTO profiles (id, display_name)")
    assert "ON CONFLICT (id) DO NOTHING" in sql


def test_response_defaults_when_no_row():
    assert to_preferences_response(None) == DEFAULT_PREFERENCES
    assert DEFAULT_PREFERENCES.daily_reminder_enabled is False
    assert DEFAULT_PREFERENCES.reminder_time == "20:00"
    assert DEFAULT_PREFERENCES.timezone is None


def test_response_formats_time_as_hh_mm():
    row = SimpleNamespace(
        daily_reminder_enabled=True,
        reminder_time=time(7, 5),
        timezone="Europe/Warsaw",
    )

    response = to_preferences_response(row)

    assert response.reminder_time == "07:05"
    assert response.daily_reminder_enabled is True
    assert response.timezone == "Europe/Warsaw"
