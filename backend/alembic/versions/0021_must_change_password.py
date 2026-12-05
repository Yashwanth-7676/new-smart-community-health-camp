"""Add must_change_password column to users table."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0021_must_change_password"
down_revision: str | None = "0020_pg_enum_and_index_fixes"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "must_change_password",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "must_change_password")
