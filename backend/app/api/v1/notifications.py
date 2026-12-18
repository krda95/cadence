from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db_session
from app.core.timezone import get_request_timezone_name
from app.dependencies.auth import CurrentUser, get_current_user
from app.models.notification import NotificationPreferences, PushSubscription
from app.schemas.notifications import (
    PreferencesResponse,
    PreferencesUpdate,
    PushTestResult,
    SubscriptionCreate,
    SubscriptionCreated,
)
from app.services.notification_preferences import (
    build_ensure_profile_statement,
    build_preferences_upsert,
    build_subscription_upsert,
    to_preferences_response,
)
from app.services.notification_sender import (
    NotificationSender,
    PushNotConfiguredError,
    build_push_payload,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])

TEST_PUSH_TITLE = "Cadence test notification"
TEST_PUSH_BODY = "Notifications are working on this device."


def get_notification_sender() -> NotificationSender:
    try:
        return NotificationSender.from_settings(get_settings())
    except PushNotConfiguredError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Push notifications are not configured",
        )


@router.get("/preferences", response_model=PreferencesResponse)
async def get_preferences(
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
) -> PreferencesResponse:
    row = await session.get(NotificationPreferences, current_user.id)
    return to_preferences_response(row)


@router.patch("/preferences", response_model=PreferencesResponse)
async def update_preferences(
    payload: PreferencesUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
) -> PreferencesResponse:
    await session.execute(build_ensure_profile_statement(current_user.id, current_user.username))
    result = await session.execute(
        build_preferences_upsert(current_user.id, payload, get_request_timezone_name())
    )
    row = result.scalar_one()
    await session.commit()

    return to_preferences_response(row)


@router.post(
    "/subscriptions",
    response_model=SubscriptionCreated,
    status_code=status.HTTP_201_CREATED,
)
async def register_subscription(
    payload: SubscriptionCreate,
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
) -> SubscriptionCreated:
    await session.execute(build_ensure_profile_statement(current_user.id, current_user.username))
    result = await session.execute(build_subscription_upsert(current_user.id, payload))
    subscription_id = result.scalar_one()

    # Make sure the preferences row exists and holds the device's timezone for background jobs.
    await session.execute(
        build_preferences_upsert(current_user.id, PreferencesUpdate(), get_request_timezone_name())
    )
    await session.commit()

    return SubscriptionCreated(id=subscription_id)


@router.delete("/subscriptions/{subscription_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_subscription(
    subscription_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    # One statement scoped to the owner: someone else's id looks exactly like a missing one.
    result = await session.execute(
        delete(PushSubscription).where(
            PushSubscription.id == subscription_id,
            PushSubscription.user_id == current_user.id,
        )
    )

    if result.rowcount == 0:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    await session.commit()


@router.post("/test", response_model=PushTestResult)
async def send_test_notification(
    current_user: CurrentUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db_session),
    sender: NotificationSender = Depends(get_notification_sender),
) -> PushTestResult:
    result = await sender.send_to_user(
        session,
        current_user.id,
        build_push_payload(TEST_PUSH_TITLE, TEST_PUSH_BODY),
    )

    if result.attempted == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No device is subscribed to notifications",
        )

    return PushTestResult(sent=result.sent, removed=result.removed, failed=result.failed)
