"""Add Step 20 token_version for instant JWT revocation and audit index."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0015_security_audit_hardening"
down_revision: str | Sequence[str] | None = "0014_analytics_reporting_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("token_version", sa.Integer(), server_default="1", nullable=False),
    )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("token_version")
