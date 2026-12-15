"""add profile onboarding status

Revision ID: 0635fcd042db
Revises: cfb5631df2ca
Create Date: 2026-12-15 17:14:09.176871

"""

from collections.abc import Sequence
from typing import Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0635fcd042db"
down_revision: Union[str, Sequence[str], None] = "cfb5631df2ca"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ONBOARDING_STATUS = postgresql.ENUM(
    "pending",
    "completed",
    "dismissed",
    name="onboarding_status",
    create_type=False,
)


def upgrade() -> None:
    ONBOARDING_STATUS.create(op.get_bind(), checkfirst=True)

    # 1) Existing rows get NULL = "account created before onboarding existed".
    op.add_column(
        "profiles",
        sa.Column("onboarding_status", ONBOARDING_STATUS, nullable=True),
    )

    # 2) Only rows inserted from now on default to 'pending'.
    op.alter_column("profiles", "onboarding_status", server_default="pending")


def downgrade() -> None:
    op.drop_column("profiles", "onboarding_status")
    ONBOARDING_STATUS.drop(op.get_bind(), checkfirst=True)
