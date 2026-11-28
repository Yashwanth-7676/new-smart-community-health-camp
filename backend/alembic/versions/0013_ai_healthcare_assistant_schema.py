"""Add Step 18 AI healthcare assistant conversations, encrypted messages, and telemetry."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0013_ai_healthcare_assistant_schema"
down_revision: str | Sequence[str] | None = "0012_advanced_notifications_comm_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    mode_enum = postgresql.ENUM(
        "GENERAL",
        "CAMP_DISCOVERY",
        "CONSULTATION_PREP",
        "DOCUMENT_EXPLAIN",
        "ROLE_GUIDANCE",
        name="ai_conversation_mode_enum",
        create_type=False,
    )
    sender_enum = postgresql.ENUM(
        "USER",
        "ASSISTANT",
        name="ai_message_sender_enum",
        create_type=False,
    )
    safety_enum = postgresql.ENUM(
        "NONE",
        "EMERGENCY",
        "DIAGNOSIS_BLOCKED",
        "PRESCRIPTION_BLOCKED",
        "INJECTION_DEFLECTED",
        "DOCUMENT_UNAVAILABLE",
        name="ai_safety_flag_enum",
        create_type=False,
    )

    if is_pg:
        mode_enum.create(bind, checkfirst=True)
        sender_enum.create(bind, checkfirst=True)
        safety_enum.create(bind, checkfirst=True)

    mode_col = (
        mode_enum
        if is_pg
        else sa.Enum(
            "GENERAL",
            "CAMP_DISCOVERY",
            "CONSULTATION_PREP",
            "DOCUMENT_EXPLAIN",
            "ROLE_GUIDANCE",
            name="ai_conversation_mode_enum",
        )
    )
    sender_col = (
        sender_enum if is_pg else sa.Enum("USER", "ASSISTANT", name="ai_message_sender_enum")
    )
    safety_col = (
        safety_enum
        if is_pg
        else sa.Enum(
            "NONE",
            "EMERGENCY",
            "DIAGNOSIS_BLOCKED",
            "PRESCRIPTION_BLOCKED",
            "INJECTION_DEFLECTED",
            "DOCUMENT_UNAVAILABLE",
            name="ai_safety_flag_enum",
        )
    )

    op.create_table(
        "ai_conversations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("user_role", sa.String(length=24), nullable=False),
        sa.Column("title", sa.String(length=140), nullable=False),
        sa.Column("context_mode", mode_col, nullable=False),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_conversations_user_id", "ai_conversations", ["user_id"])

    op.create_table(
        "ai_messages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=False),
        sa.Column("sender_role", sender_col, nullable=False),
        sa.Column("content_encrypted", sa.LargeBinary(), nullable=False),
        sa.Column("safety_flag", safety_col, nullable=False),
        sa.Column("references_json", sa.Text(), nullable=True),
        sa.Column("provider_used", sa.String(length=40), nullable=True),
        sa.Column("model_used", sa.String(length=80), nullable=True),
        sa.Column("fallback_used", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["conversation_id"], ["ai_conversations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_messages_conversation_id", "ai_messages", ["conversation_id"])

    op.create_table(
        "ai_usage_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("conversation_id", sa.Uuid(), nullable=True),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("model", sa.String(length=80), nullable=False),
        sa.Column("status", sa.String(length=40), nullable=False),
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("latency_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_code", sa.String(length=60), nullable=True),
        sa.Column("safety_event", sa.String(length=40), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["conversation_id"], ["ai_conversations.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_usage_logs_user_id", "ai_usage_logs", ["user_id"])
    op.create_index("ix_ai_usage_logs_conversation_id", "ai_usage_logs", ["conversation_id"])


def downgrade() -> None:
    op.drop_index("ix_ai_usage_logs_conversation_id", table_name="ai_usage_logs")
    op.drop_index("ix_ai_usage_logs_user_id", table_name="ai_usage_logs")
    op.drop_table("ai_usage_logs")

    op.drop_index("ix_ai_messages_conversation_id", table_name="ai_messages")
    op.drop_table("ai_messages")

    op.drop_index("ix_ai_conversations_user_id", table_name="ai_conversations")
    op.drop_table("ai_conversations")

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for enum_name in (
            "ai_safety_flag_enum",
            "ai_message_sender_enum",
            "ai_conversation_mode_enum",
        ):
            op.execute(f"DROP TYPE IF EXISTS {enum_name}")
