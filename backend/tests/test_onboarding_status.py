import pytest
from pydantic import ValidationError

from app.models.enums import OnboardingStatus
from app.schemas.profile import OnboardingStatusUpdate


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("completed", OnboardingStatus.COMPLETED),
        ("dismissed", OnboardingStatus.DISMISSED),
    ],
)
def test_onboarding_status_update_accepts_completed_and_dismissed(
    raw: str,
    expected: OnboardingStatus,
) -> None:
    payload = OnboardingStatusUpdate(status=raw)

    assert payload.status is expected


def test_onboarding_status_update_rejects_pending() -> None:
    with pytest.raises(ValidationError, match="pending"):
        OnboardingStatusUpdate(status="pending")


def test_onboarding_status_update_rejects_unknown_value() -> None:
    with pytest.raises(ValidationError):
        OnboardingStatusUpdate(status="foo")
