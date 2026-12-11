"""Add is_demo isolation flags to users and health_camps tables."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0022_demo_isolation_flags"
down_revision: str | None = "0021_must_change_password"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "is_demo",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "health_camps",
        sa.Column(
            "is_demo",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )


def downgrade() -> None:
    op.drop_column("health_camps", "is_demo")
    op.drop_column("users", "is_demo")
