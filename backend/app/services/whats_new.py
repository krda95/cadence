from uuid import UUID

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import Insert, insert

from app.models.profile import Profile


def build_whats_new_ack_statement(
    user_id: UUID,
    display_name: str | None,
    release_id: int,
) -> Insert:
    """Saves the release as seen, but never lowers an ID that is already stored."""
    statement = insert(Profile).values(
        id=user_id,
        display_name=display_name,
        last_seen_whats_new_release_id=release_id,
    )

    return statement.on_conflict_do_update(
        index_elements=[Profile.id],
        set_={
            "last_seen_whats_new_release_id": func.greatest(
                Profile.last_seen_whats_new_release_id,
                statement.excluded.last_seen_whats_new_release_id,
            ),
            "updated_at": func.now(),
        },
    )
