"""Sends Web Push messages to a user's devices.

Knows nothing about schedules or reminder rules: the test endpoint and, later, the daily
reminder job both call `send_to_user`.
"""

import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

import aiohttp
from pywebpush import WebPushException, webpush_async
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import PushSubscription

logger = logging.getLogger(__name__)

# Push service answers meaning "this subscription is gone for good".
GONE_STATUS_CODES = frozenset({404, 410})

PUSH_TIMEOUT_SECONDS = 10
# How long the push service keeps the message while the device is offline.
DEFAULT_TTL_SECONDS = 60 * 60

NOTIFICATION_ICON = "/icons/icon-192x192.png"


class PushNotConfiguredError(Exception):
    """VAPID private key or subject is missing from the settings."""


class _VapidSettings(Protocol):
    vapid_private_key: str | None
    vapid_subject: str | None


@dataclass(frozen=True)
class DeliveryResult:
    sent: int = 0
    removed: int = 0
    failed: int = 0

    @property
    def attempted(self) -> int:
        return self.sent + self.removed + self.failed


def build_push_payload(title: str, body: str, url: str = "/today") -> dict[str, Any]:
    """Payload in the format the Angular service worker shows and handles on click."""
    return {
        "notification": {
            "title": title,
            "body": body,
            "icon": NOTIFICATION_ICON,
            "data": {
                "onActionClick": {
                    "default": {"operation": "navigateLastFocusedOrOpen", "url": url},
                },
            },
        },
    }


class NotificationSender:
    def __init__(
        self,
        private_key: str,
        subject: str,
        send: Callable[..., Awaitable[Any]] = webpush_async,
        ttl: int = DEFAULT_TTL_SECONDS,
    ) -> None:
        self._private_key = private_key
        self._subject = subject
        self._send = send
        self._ttl = ttl

    @classmethod
    def from_settings(cls, settings: _VapidSettings) -> "NotificationSender":
        if not settings.vapid_private_key or not settings.vapid_subject:
            raise PushNotConfiguredError("VAPID_PRIVATE_KEY and VAPID_SUBJECT must be set")

        return cls(private_key=settings.vapid_private_key, subject=settings.vapid_subject)

    def _claims(self) -> dict[str, str]:
        # A new dict for every message: pywebpush writes the push service's "aud" into it,
        # and devices of one user can use different services (Google, Apple, Mozilla).
        return {"sub": self._subject}

    async def send_to_user(
        self,
        session: AsyncSession,
        user_id: UUID,
        payload: dict[str, Any],
    ) -> DeliveryResult:
        """Sends to every device of the user; deletes subscriptions the push service dropped."""
        result = await session.execute(
            select(PushSubscription).where(PushSubscription.user_id == user_id)
        )
        subscriptions = result.scalars().all()

        data = json.dumps(payload)
        sent = removed = failed = 0

        for subscription in subscriptions:
            try:
                await self._send(
                    subscription_info={
                        "endpoint": subscription.endpoint,
                        "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                    },
                    data=data,
                    vapid_private_key=self._private_key,
                    vapid_claims=self._claims(),
                    ttl=self._ttl,
                    timeout=PUSH_TIMEOUT_SECONDS,
                )
                sent += 1
            except WebPushException as error:
                if error.status_code in GONE_STATUS_CODES:
                    await session.delete(subscription)
                    removed += 1
                else:
                    logger.warning(
                        "Push to subscription %s failed (status %s): %s",
                        subscription.id,
                        error.status_code,
                        error.message,
                    )
                    failed += 1
            except (aiohttp.ClientError, TimeoutError) as error:
                logger.warning("Push to subscription %s failed: %r", subscription.id, error)
                failed += 1

        if removed:
            await session.commit()

        return DeliveryResult(sent=sent, removed=removed, failed=failed)
