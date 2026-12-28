"""Endpoints called by machines (the external scheduler), not by the app. Hidden from /docs."""

import secrets
from dataclasses import asdict
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.notifications import get_notification_sender
from app.core.config import get_settings
from app.core.database import get_db_session
from app.schemas.notifications import ReminderRunResponse
from app.services.daily_reminders import run_due_reminders
from app.services.notification_sender import NotificationSender

router = APIRouter(prefix="/internal", tags=["Internal"], include_in_schema=False)

CRON_SECRET_HEADER = "X-Cron-Secret"


def require_cron_secret(
    x_cron_secret: str | None = Header(default=None, alias=CRON_SECRET_HEADER),
) -> None:
    expected = get_settings().cron_secret

    # Empty counts as unset: an empty secret would let an empty header in.
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Reminder job is not configured",
        )

    # Bytes: compare_digest refuses non-ASCII str, and a stranger's header must not cause a 500.
    if x_cron_secret is None or not secrets.compare_digest(
        x_cron_secret.encode(), expected.encode()
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid cron secret",
        )


@router.post(
    "/reminders/run",
    response_model=ReminderRunResponse,
    # Route dependencies run before the parameters below: a stranger gets 401, never a 503
    # that reveals whether push is configured.
    dependencies=[Depends(require_cron_secret)],
)
async def run_reminders(
    session: AsyncSession = Depends(get_db_session),
    sender: NotificationSender = Depends(get_notification_sender),
) -> ReminderRunResponse:
    result = await run_due_reminders(session, sender, datetime.now(UTC))
    return ReminderRunResponse(**asdict(result))
