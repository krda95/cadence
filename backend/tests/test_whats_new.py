from datetime import datetime, timezone
from uuid import uuid4

import pytest
from app.services.whats_new import build_whats_new_ack_statement
from pydantic import ValidationError
from sqlalchemy.dialects import postgresql

from app.schemas.profile import ProfileResponse, WhatsNewAcknowledge


@pytest.mark.parametrize("release_id", [1, 42])
def test_ack_accepts_positive_int(release_id: int) -> None:
    assert WhatsNewAcknowledge(release_id=release_id).release_id == release_id


@pytest.mark.parametrize("raw", [0, -1, "3", 3.5, True, None])
def test_ack_rejects_invalid(raw: object) -> None:
    with pytest.raises(ValidationError):
        WhatsNewAcknowledge(release_id=raw)


def test_ack_rejects_missing_field() -> None:
    with pytest.raises(ValidationError):
        WhatsNewAcknowledge()


def test_ack_statement_upserts_with_greatest() -> None:
    statement = build_whats_new_ack_statement(uuid4(), "Kris", 3)

    sql = str(statement.compile(dialect=postgresql.dialect()))

    assert "ON CONFLICT (id) DO UPDATE" in sql
    assert (
        "greatest(profiles.last_seen_whats_new_release_id, "
        "excluded.last_seen_whats_new_release_id)"
    ) in sql


@pytest.mark.parametrize("last_seen", [None, 3])
def test_profile_response_includes_last_seen(last_seen: int | None) -> None:
    now = datetime.now(timezone.utc)
    response = ProfileResponse(
        id=uuid4(),
        email="a@b.c",
        display_name=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
        has_password=True,
        onboarding_status=None,
        last_seen_whats_new_release_id=last_seen,
    )

    assert response.model_dump()["last_seen_whats_new_release_id"] == last_seen
