import logging
from datetime import UTC, datetime, time
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from sqlalchemy.dialects import postgresql

from app.models.enums import NotificationStatus
from app.services.daily_reminders import ReminderRunResult, run_due_reminders
from app.services.notification_sender import DeliveryResult

# 20:05 in Warsaw (winter): due for a 20:00 reminder, not for an 08:00 one.
NOW = datetime(2026, 12, 22, 19, 5, tzinfo=UTC)
WARSAW = "Europe/Warsaw"


def candidate(reminder_time: time = time(20, 0)) -> SimpleNamespace:
    return SimpleNamespace(
        user_id=uuid4(), timezone=WARSAW, reminder_time=reminder_time
    )


def rows(*items) -> MagicMock:
    result = MagicMock()
    result.all.return_value = list(items)
    return result


def scalar(value) -> MagicMock:
    result = MagicMock()
    result.scalar_one.return_value = value
    result.scalar_one_or_none.return_value = value
    return result


def due_user_results(missing: int = 2, log_id=None) -> list:
    """What execute returns for one due user: count, ensure log, claim, record."""
    return [scalar(missing), MagicMock(), scalar(log_id or uuid4()), MagicMock()]


def make_session(*results) -> MagicMock:
    session = MagicMock()
    session.execute = AsyncMock(side_effect=list(results))
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    return session


@pytest.fixture
def sender():
    fake = MagicMock()
    fake.send_to_user = AsyncMock(return_value=DeliveryResult(sent=1))
    return fake


def executed(session) -> list:
    return [call.args[0] for call in session.execute.await_args_list]


def recorded_status(statement) -> NotificationStatus:
    return statement.compile(dialect=postgresql.dialect()).params["status"]


async def test_no_candidates(sender):
    session = make_session(rows())

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult()
    sender.send_to_user.assert_not_awaited()


async def test_not_due_user_is_not_queried(sender):
    session = make_session(rows(candidate(time(8, 0))))

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=0)
    assert session.execute.await_count == 1


async def test_nothing_missing_is_skipped(sender):
    session = make_session(rows(candidate()), scalar(0))

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, skipped=1)
    assert session.execute.await_count == 2  # candidates + count, no log row
    sender.send_to_user.assert_not_awaited()


async def test_unclaimable_is_skipped(sender):
    session = make_session(rows(candidate()), scalar(2), MagicMock(), scalar(None))

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, skipped=1)
    sender.send_to_user.assert_not_awaited()


async def test_claim_committed_before_send(sender):
    session = make_session(rows(candidate()), *due_user_results())
    commits_at_send = []

    async def send(*args, **kwargs):
        commits_at_send.append(session.commit.await_count)
        return DeliveryResult(sent=1)

    sender.send_to_user.side_effect = send

    await run_due_reminders(session, sender, NOW)

    assert commits_at_send == [1]
    assert session.commit.await_count == 2


async def test_sent_marks_sent(sender):
    sender.send_to_user.return_value = DeliveryResult(sent=1, failed=1)
    session = make_session(rows(candidate()), *due_user_results())

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, sent=1)
    assert recorded_status(executed(session)[-1]) == NotificationStatus.SENT


async def test_payload_counts_missing_goals(sender):
    user = candidate()
    session = make_session(rows(user), *due_user_results(missing=3))

    await run_due_reminders(session, sender, NOW)

    _, user_id, payload = sender.send_to_user.await_args.args
    notification = payload["notification"]
    assert user_id == user.user_id
    assert notification["title"] == "3 daily goals left to log"
    assert notification["body"] == "Take a minute to check in today."
    assert notification["data"]["onActionClick"]["default"]["url"] == "/today"


async def test_all_devices_gone_marks_failed(sender):
    sender.send_to_user.return_value = DeliveryResult(removed=2)
    session = make_session(rows(candidate()), *due_user_results())

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, failed=1)
    assert recorded_status(executed(session)[-1]) == NotificationStatus.FAILED


async def test_one_user_error_does_not_stop_others(sender):
    sender.send_to_user.side_effect = [
        RuntimeError("push service down"),
        DeliveryResult(sent=1),
    ]
    first, second = candidate(), candidate()
    session = make_session(
        rows(first, second),
        scalar(1),
        MagicMock(),
        scalar(uuid4()),  # first user: count, ensure, claim
        MagicMock(),  # first user: marked failed after the error
        *due_user_results(),  # second user
    )

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=2, due=2, sent=1, failed=1)
    session.rollback.assert_awaited_once()
    assert recorded_status(executed(session)[4]) == NotificationStatus.FAILED


async def test_error_before_claim_counts_failed_without_record(sender):
    session = make_session(rows(candidate()), RuntimeError("db down"))

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, failed=1)
    assert session.execute.await_count == 2
    sender.send_to_user.assert_not_awaited()


async def test_error_after_delivery_does_not_allow_retry(sender):
    # The push reached the user but saving "sent" failed: do not mark it failed,
    # otherwise the next run would send a second reminder.
    session = make_session(
        rows(candidate()),
        scalar(1),
        MagicMock(),
        scalar(uuid4()),
        RuntimeError("db down"),
    )

    result = await run_due_reminders(session, sender, NOW)

    assert result == ReminderRunResult(candidates=1, due=1, failed=1)
    assert session.execute.await_count == 5  # no extra "failed" record after the error
    session.rollback.assert_awaited_once()


async def test_logs_counts_without_user_ids(sender, caplog):
    user = candidate()
    session = make_session(rows(user), *due_user_results())

    with caplog.at_level(logging.INFO):
        await run_due_reminders(session, sender, NOW)

    assert "candidates=1 due=1 sent=1 failed=0 skipped=0" in caplog.text
    assert str(user.user_id) not in caplog.text


async def test_error_log_has_no_details(sender, caplog):
    sender.send_to_user.side_effect = RuntimeError("secret detail")
    session = make_session(
        rows(candidate()), scalar(1), MagicMock(), scalar(uuid4()), MagicMock()
    )

    with caplog.at_level(logging.ERROR):
        await run_due_reminders(session, sender, NOW)

    assert "Daily reminder failed: RuntimeError" in caplog.text
    assert "secret detail" not in caplog.text
