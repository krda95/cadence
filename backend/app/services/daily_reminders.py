"""Daily reminder job: finds who is due and sends one push per user and local date.

Knows nothing about what triggers it (an external pinger today). The caller passes `now`.
"""

import logging
from collections import Counter
from dataclasses import dataclass
from datetime import date, datetime
from enum import Enum
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.daily_reminder_queries import (
    build_candidates_query,
    build_claim_attempt,
    build_ensure_log,
    build_missing_daily_goals_count,
    build_record_result,
)
from app.services.daily_reminder_rules import (
    REMINDER_TITLE,
    due_local_date,
    reminder_body,
)
from app.services.notification_sender import (
    DeliveryResult,
    NotificationSender,
    build_push_payload,
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ReminderRunResult:
    candidates: int = 0
    due: int = 0
    sent: int = 0
    failed: int = 0
    skipped: int = 0


class _Outcome(str, Enum):
    SENT = "sent"
    FAILED = "failed"
    SKIPPED = "skipped"


async def run_due_reminders(
    session: AsyncSession,
    sender: NotificationSender,
    now: datetime,
) -> ReminderRunResult:
    """One run of the job. Safe to call often and concurrently: each send is claimed first."""
    candidates = (await session.execute(build_candidates_query())).all()

    due_users: list[tuple[UUID, date]] = []
    for candidate in candidates:
        local_date = due_local_date(now, candidate.timezone, candidate.reminder_time)
        if local_date is not None:
            due_users.append((candidate.user_id, local_date))

    # One user at a time: enough for today's user count (see the spec, "Left to the builder").
    outcomes: Counter[_Outcome] = Counter()
    for user_id, local_date in due_users:
        outcomes[await _remind_user(session, sender, user_id, local_date)] += 1

    result = ReminderRunResult(
        candidates=len(candidates),
        due=len(due_users),
        sent=outcomes[_Outcome.SENT],
        failed=outcomes[_Outcome.FAILED],
        skipped=outcomes[_Outcome.SKIPPED],
    )
    logger.info(
        "Daily reminders: candidates=%d due=%d sent=%d failed=%d skipped=%d",
        result.candidates,
        result.due,
        result.sent,
        result.failed,
        result.skipped,
    )
    return result


async def _remind_user(
    session: AsyncSession,
    sender: NotificationSender,
    user_id: UUID,
    local_date: date,
) -> _Outcome:
    log_id: UUID | None = None
    delivery: DeliveryResult | None = None

    try:
        missing = (
            await session.execute(build_missing_daily_goals_count(user_id, local_date))
        ).scalar_one()
        if missing == 0:
            return _Outcome.SKIPPED

        await session.execute(build_ensure_log(user_id, local_date))
        log_id = (
            await session.execute(build_claim_attempt(user_id, local_date))
        ).scalar_one_or_none()
        if log_id is None:
            # Already sent, given up, or another run is sending right now.
            return _Outcome.SKIPPED

        # Saved before sending: a crash mid-send still counts as an attempt.
        await session.commit()

        delivery = await sender.send_to_user(
            session,
            user_id,
            build_push_payload(REMINDER_TITLE, reminder_body(missing)),
        )
        sent = delivery.sent > 0

        await session.execute(build_record_result(log_id, sent=sent))
        await session.commit()
        return _Outcome.SENT if sent else _Outcome.FAILED

    except Exception as error:
        # Type only: database errors can carry bound parameters such as the user id.
        logger.error("Daily reminder failed: %s", type(error).__name__)
        await session.rollback()

        # Allow a retry only if nothing reached the user: a second reminder is worse than none.
        if log_id is not None and (delivery is None or delivery.sent == 0):
            await _mark_failed(session, log_id)

        return _Outcome.FAILED


async def _mark_failed(session: AsyncSession, log_id: UUID) -> None:
    """Best effort: if this fails too, the row stays pending and that day is skipped."""
    try:
        await session.execute(build_record_result(log_id, sent=False))
        await session.commit()
    except Exception as error:
        logger.error(
            "Could not mark daily reminder as failed: %s", type(error).__name__
        )
        await session.rollback()
