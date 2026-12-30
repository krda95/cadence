import logging
from datetime import UTC, date, datetime, time
from zoneinfo import ZoneInfo

import pytest

from app.services.daily_reminder_rules import (
    REMINDER_BODY,
    due_local_date,
    reminder_title,
)

WARSAW = "Europe/Warsaw"
EVENING = time(20, 0)


def utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=UTC)


def test_not_due_before_reminder_time():
    # 18:59 UTC in winter is 19:59 in Warsaw.
    assert due_local_date(utc(2026, 12, 22, 18, 59), WARSAW, EVENING) is None


def test_due_at_reminder_time():
    assert due_local_date(utc(2026, 12, 22, 19, 0), WARSAW, EVENING) == date(
        2026, 12, 22
    )


def test_due_at_end_of_window():
    # 22:00 local: exactly reminder_time + 2 h still counts.
    assert due_local_date(utc(2026, 12, 22, 21, 0), WARSAW, EVENING) == date(
        2026, 12, 22
    )


def test_not_due_after_window():
    assert due_local_date(utc(2026, 12, 22, 21, 0, 1), WARSAW, EVENING) is None


def test_summer_offset():
    # 18:30 UTC in July is 20:30 CEST.
    assert due_local_date(utc(2027, 7, 1, 18, 30), WARSAW, EVENING) == date(2027, 7, 1)


def test_window_does_not_cross_midnight():
    late = time(23, 0)

    # 23:30 local on 22 Dec: due for that date.
    assert due_local_date(utc(2026, 12, 22, 22, 30), WARSAW, late) == date(2026, 12, 22)
    # 00:10 local on 23 Dec: a new local date, its window starts at 23:00.
    assert due_local_date(utc(2026, 12, 22, 23, 10), WARSAW, late) is None


@pytest.mark.parametrize("day", [date(2027, 3, 28), date(2027, 10, 31)])
def test_dst_change_days(day):
    local = datetime.combine(day, time(20, 30), tzinfo=ZoneInfo(WARSAW))

    assert due_local_date(local.astimezone(UTC), WARSAW, EVENING) == day


def test_utc_zone():
    assert due_local_date(utc(2026, 12, 22, 20, 15), "UTC", EVENING) == date(
        2026, 12, 22
    )


def test_invalid_zone_returns_none(caplog):
    with caplog.at_level(logging.WARNING):
        assert due_local_date(utc(2026, 12, 22, 19, 30), "Mars/Base", EVENING) is None

    assert "invalid" in caplog.text
    assert "Mars/Base" not in caplog.text


def test_body():
    assert REMINDER_BODY == "Take a minute to check in today."


def test_title_singular():
    assert reminder_title(1) == "1 daily goal left to log"


def test_title_plural():
    assert reminder_title(3) == "3 daily goals left to log"
