from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import OnboardingStatus


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    display_name: str | None
    avatar_url: str | None
    created_at: datetime
    updated_at: datetime
    has_password: bool
    onboarding_status: OnboardingStatus | None
    last_seen_whats_new_release_id: int | None


class OnboardingStatusUpdate(BaseModel):
    status: OnboardingStatus

    @field_validator("status")
    @classmethod
    def status_must_be_final(cls, value: OnboardingStatus) -> OnboardingStatus:
        if value == OnboardingStatus.PENDING:
            raise ValueError("Onboarding status cannot be set back to pending")
        return value


class WhatsNewAcknowledge(BaseModel):
    release_id: int = Field(strict=True, gt=0)
