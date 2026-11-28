"""SQLAlchemy models for Step 18 AI Healthcare Assistant & Safety Governance."""

import enum
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, LargeBinary, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class AIConversationMode(enum.StrEnum):
    """Supported contextual focus modes for AI assistance."""

    GENERAL = "GENERAL"
    CAMP_DISCOVERY = "CAMP_DISCOVERY"
    CONSULTATION_PREP = "CONSULTATION_PREP"
    DOCUMENT_EXPLAIN = "DOCUMENT_EXPLAIN"
    ROLE_GUIDANCE = "ROLE_GUIDANCE"


class AIMessageSender(enum.StrEnum):
    """Participant role inside an AI conversation."""

    USER = "USER"
    ASSISTANT = "ASSISTANT"


class AISafetyFlag(enum.StrEnum):
    """Clinical safety classification attached to AI messages."""

    NONE = "NONE"
    EMERGENCY = "EMERGENCY"
    DIAGNOSIS_BLOCKED = "DIAGNOSIS_BLOCKED"
    PRESCRIPTION_BLOCKED = "PRESCRIPTION_BLOCKED"
    INJECTION_DEFLECTED = "INJECTION_DEFLECTED"
    DOCUMENT_UNAVAILABLE = "DOCUMENT_UNAVAILABLE"


class AIConversation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Owner-scoped AI healthcare assistant conversation with retention lifecycle."""

    __tablename__ = "ai_conversations"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    user_role: Mapped[str] = mapped_column(String(24), nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    context_mode: Mapped[AIConversationMode] = mapped_column(
        Enum(AIConversationMode, name="ai_conversation_mode_enum"),
        default=AIConversationMode.GENERAL,
        nullable=False,
    )
    last_message_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC) + timedelta(days=30),
        nullable=False,
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    messages: Mapped[list["AIMessage"]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="AIMessage.created_at.asc()",
    )


class AIMessage(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """AES-256-GCM encrypted AI conversation turn with safety & source metadata."""

    __tablename__ = "ai_messages"

    conversation_id: Mapped[UUID] = mapped_column(
        ForeignKey("ai_conversations.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    sender_role: Mapped[AIMessageSender] = mapped_column(
        Enum(AIMessageSender, name="ai_message_sender_enum"),
        nullable=False,
    )
    content_encrypted: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    safety_flag: Mapped[AISafetyFlag] = mapped_column(
        Enum(AISafetyFlag, name="ai_safety_flag_enum"),
        default=AISafetyFlag.NONE,
        nullable=False,
    )
    references_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    provider_used: Mapped[str | None] = mapped_column(String(40), nullable=True)
    model_used: Mapped[str | None] = mapped_column(String(80), nullable=True)
    fallback_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    conversation: Mapped[AIConversation] = relationship(back_populates="messages")


class AIUsageLog(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """De-identified operational telemetry for AI provider usage, latency & errors."""

    __tablename__ = "ai_usage_logs"

    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    conversation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("ai_conversations.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    model: Mapped[str] = mapped_column(String(80), nullable=False)
    status: Mapped[str] = mapped_column(String(40), nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(60), nullable=True)
    safety_event: Mapped[str | None] = mapped_column(String(40), nullable=True)
