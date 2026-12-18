"""enable rls on existing tables

Revision ID: c3e7a91f5d20
Revises: ba49c8d0bf10
Create Date: 2026-12-18 14:10:00.000000

RLS on these tables was first turned on by hand in the Supabase dashboard; this records it in code
so a fresh database gets the same protection. Supabase exposes the public schema through its REST
API; RLS with no policies blocks that path. The backend connects as the table owner, which
bypasses RLS. ENABLE is a no-op on tables that already have it, and existing policies are untouched.

"""

from collections.abc import Sequence
from typing import Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c3e7a91f5d20"
down_revision: Union[str, Sequence[str], None] = "ba49c8d0bf10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TABLES = ("profiles", "goals", "goal_entries", "alembic_version")


def upgrade() -> None:
    for table in TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    # Intentionally empty: disabling RLS would also undo the settings made in the dashboard
    # and open these tables to the REST API.
    pass
