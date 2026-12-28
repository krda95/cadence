from datetime import date
from uuid import uuid4

from app.services.daily_reminder_queries import (
    MAX_ATTEMPTS,
    build_candidates_query,
    build_claim_attempt,
    build_ensure_log,
    build_missing_daily_goals_count,
    build_record_result,
)
from sqlalchemy.dialects import postgresql

DAY = date(2026, 12, 22)


def compile_sql(statement) -> str:
    return str(statement.compile(dialect=postgresql.dialect()))


def bound_values(statement) -> list:
    """Values the statement sends as parameters, e.g. enum members and numbers."""
    return list(statement.compile(dialect=postgresql.dialect()).params.values())


def where_part(sql: str) -> str:
    return sql.split("WHERE", 1)[1].split("RETURNING", 1)[0]


def set_part(sql: str) -> str:
    return sql.split(" SET ", 1)[1].split("WHERE", 1)[0]


def test_candidates_filter_enabled_timezone_and_device():
    sql = compile_sql(build_candidates_query())

    assert "notification_preferences.daily_reminder_enabled IS true" in sql
    assert "notification_preferences.timezone IS NOT NULL" in sql
    assert "EXISTS (SELECT" in sql
    assert "push_subscriptions.user_id = notification_preferences.user_id" in sql


def test_candidates_return_what_the_due_check_needs():
    sql = compile_sql(build_candidates_query())
    columns = sql.split("FROM", 1)[0]

    assert "notification_preferences.user_id" in columns
    assert "notification_preferences.timezone" in columns
    assert "notification_preferences.reminder_time" in columns


def test_missing_count_only_active_daily_goals_without_entry():
    statement = build_missing_daily_goals_count(uuid4(), DAY)
    sql = compile_sql(statement)

    assert sql.startswith("SELECT count(*)")
    assert "goals.owner_id =" in sql
    assert "goals.is_active IS true" in sql
    assert "goals.period =" in sql
    assert "NOT (EXISTS (SELECT" in sql
    assert "goal_entries.goal_id = goals.id" in sql
    assert "goal_entries.entry_date =" in sql
    assert "daily" in bound_values(statement)
    assert DAY in bound_values(statement)


def test_missing_count_ignores_entry_value():
    # An entry of 0 is a real log (e.g. MAX goals), so the value must not matter.
    sql = compile_sql(build_missing_daily_goals_count(uuid4(), DAY))

    assert "goal_entries.value" not in sql


def test_ensure_log_does_nothing_on_conflict():
    statement = build_ensure_log(uuid4(), DAY)
    sql = compile_sql(statement)

    assert sql.startswith("INSERT INTO notification_logs")
    assert "ON CONFLICT (user_id, notification_type, local_date) DO NOTHING" in sql
    assert "daily_reminder" in bound_values(statement)
    assert "pending" in bound_values(statement)
    assert 0 in bound_values(statement)


def test_claim_condition():
    statement = build_claim_attempt(uuid4(), DAY)
    sql = compile_sql(statement)
    values = bound_values(statement)

    assert sql.startswith("UPDATE notification_logs SET")
    assert "attempts=(notification_logs.attempts +" in set_part(sql)
    where = where_part(sql)
    assert "notification_logs.user_id =" in where
    assert "notification_logs.notification_type =" in where
    assert "notification_logs.local_date =" in where
    assert "notification_logs.attempts <" in where
    assert " OR " in where
    assert "RETURNING notification_logs.id" in sql
    assert {"pending", "failed", "daily_reminder"} <= set(values)
    assert MAX_ATTEMPTS == 3
    assert 3 in values


def test_claim_skips_identity_map_sync():
    statement = build_claim_attempt(uuid4(), DAY)

    assert statement.get_execution_options()["synchronize_session"] is False


def test_record_sent_sets_sent_at():
    statement = build_record_result(uuid4(), sent=True)
    sql = compile_sql(statement)

    assert "sent_at=now()" in set_part(sql)
    assert "sent" in bound_values(statement)
    assert "notification_logs.id =" in where_part(sql)


def test_record_failed_keeps_sent_at():
    statement = build_record_result(uuid4(), sent=False)
    sql = compile_sql(statement)

    assert "sent_at" not in sql
    assert "failed" in bound_values(statement)


def test_record_skips_identity_map_sync():
    statement = build_record_result(uuid4(), sent=True)

    assert statement.get_execution_options()["synchronize_session"] is False
