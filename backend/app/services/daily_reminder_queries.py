"""SQL statements for the daily reminder job.

Builders only: nothing here touches the database. The service executes them.
"""

from datetime import date
from uuid import UUID

from sqlalchemy import Select, Update, and_, exists, func, or_, select, update
from sqlalchemy.dialects.postgresql import Insert, insert

from app.models.enums import GoalPeriod, NotificationStatus, NotificationType
from app.models.goal import Goal
from app.models.goal_entry import GoalEntry
from app.models.notification import (
    NotificationLog,
    NotificationPreferences,
    PushSubscription,
)

# Sends per user and local date; after that the day is given up.
MAX_ATTEMPTS = 3


def build_candidates_query() -> Select:
    """Users who could get a reminder at some point today: (user_id, timezone, reminder_time).

    Whether it is due right now is decided in Python, per user's timezone.
    """
    has_device = exists().where(
        PushSubscription.user_id == NotificationPreferences.user_id
    )

    return select(
        NotificationPreferences.user_id,
        NotificationPreferences.timezone,
        NotificationPreferences.reminder_time,
    ).where(
        NotificationPreferences.daily_reminder_enabled.is_(True),
        NotificationPreferences.timezone.is_not(None),
        has_device,
    )


def build_missing_daily_goals_count(user_id: UUID, local_date: date) -> Select:
    """How many active daily goals have no entry for the date. Any entry counts, even 0."""
    logged = exists().where(
        GoalEntry.goal_id == Goal.id,
        GoalEntry.entry_date == local_date,
    )

    return (
        select(func.count())
        .select_from(Goal)
        .where(
            Goal.owner_id == user_id,
            Goal.is_active.is_(True),
            Goal.period == GoalPeriod.DAILY,
            ~logged,
        )
    )


def build_ensure_log(user_id: UUID, local_date: date) -> Insert:
    """Creates today's log row; an existing row (any status) is left untouched."""
    return (
        insert(NotificationLog)
        .values(
            user_id=user_id,
            notification_type=NotificationType.DAILY_REMINDER,
            local_date=local_date,
            status=NotificationStatus.PENDING,
            attempts=0,
        )
        .on_conflict_do_nothing(
            index_elements=[
                NotificationLog.user_id,
                NotificationLog.notification_type,
                NotificationLog.local_date,
            ]
        )
    )


def build_claim_attempt(user_id: UUID, local_date: date) -> Update:
    """Takes the next send attempt; returns the log id, or no row if there is nothing to take.

    Atomic: a second run claiming the same row at the same time waits for the first one's row
    lock, then re-checks the WHERE against (pending, attempts >= 1) and matches nothing.
    """
    not_started = and_(
        NotificationLog.status == NotificationStatus.PENDING,
        NotificationLog.attempts == 0,
    )
    retryable = and_(
        NotificationLog.status == NotificationStatus.FAILED,
        NotificationLog.attempts < MAX_ATTEMPTS,
    )

    return (
        update(NotificationLog)
        .where(
            NotificationLog.user_id == user_id,
            NotificationLog.notification_type == NotificationType.DAILY_REMINDER,
            NotificationLog.local_date == local_date,
            or_(not_started, retryable),
        )
        .values(
            status=NotificationStatus.PENDING,
            attempts=NotificationLog.attempts + 1,
        )
        .returning(NotificationLog.id)
        # Bulk UPDATE: do not try to sync objects in the session's identity map.
        .execution_options(synchronize_session=False)
    )


def build_record_result(log_id: UUID, sent: bool) -> Update:
    """Stores how the claimed attempt ended."""
    if sent:
        values = {"status": NotificationStatus.SENT, "sent_at": func.now()}
    else:
        values = {"status": NotificationStatus.FAILED}

    return (
        update(NotificationLog)
        .where(NotificationLog.id == log_id)
        .values(**values)
        .execution_options(synchronize_session=False)
    )
