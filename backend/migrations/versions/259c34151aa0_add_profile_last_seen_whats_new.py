"""add profile last seen whats new

Revision ID: 259c34151aa0
Revises: 0635fcd042db
Create Date: 2026-12-17 11:57:17.583216

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "259c34151aa0"
down_revision: Union[str, Sequence[str], None] = "0635fcd042db"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "profiles",
        sa.Column("last_seen_whats_new_release_id", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("profiles", "last_seen_whats_new_release_id")
