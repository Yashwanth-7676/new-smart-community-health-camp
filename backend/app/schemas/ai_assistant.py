"""Pydantic schemas for Step 18 AI Healthcare Assistant & Clinical Safety Controls."""

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from app.models.ai_assistant import AIConversationMode, AIMessageSender, AISafetyFlag


class AIReferenceLink(BaseModel):
    """Verified platform navigation or record link grounded in backend retrieval."""

    label: str
    url: str
    source_type: str


class AICapabilitiesResponse(BaseModel):
    """Non-secret AI configuration status and role-scoped feature metadata."""

    provider: str
    model: str
    provider_configured: bool
    retention_days: int
    max_input_chars: int
    role: str
    allowed_modes: list[AIConversationMode]
    safety_disclaimers: list[str]
    privacy_notice: str


class AIConversationCreateRequest(BaseModel):
    """Start a new user-owned AI conversation."""

    title: str = Field(default="New Health Camp Inquiry", min_length=1, max_length=140)
    context_mode: AIConversationMode = AIConversationMode.GENERAL


class AIConversationUpdateRequest(BaseModel):
    """Rename an existing owned AI conversation."""

    title: str = Field(min_length=1, max_length=140)


class AIConversationSummary(BaseModel):
    """Metadata item for a user's AI conversation history list."""

    id: UUID
    title: str
    context_mode: AIConversationMode
    last_message_at: datetime
    expires_at: datetime
    created_at: datetime


class AIMessageItem(BaseModel):
    """Decrypted message turn serialized strictly for the owning user."""

    id: UUID
    conversation_id: UUID
    sender_role: AIMessageSender
    content: str
    safety_flag: AISafetyFlag
    references: list[AIReferenceLink] = Field(default_factory=list)
    provider_used: str | None = None
    model_used: str | None = None
    fallback_used: bool = False
    created_at: datetime


class AIConversationDetailResponse(BaseModel):
    """Full conversation thread for the authenticated owner."""

    conversation: AIConversationSummary
    messages: list[AIMessageItem]


class AIChatRequest(BaseModel):
    """Validated user prompt request bound strictly to the authenticated user."""

    message: str = Field(min_length=1, max_length=2500)
    conversation_id: UUID | None = None
    context_mode: AIConversationMode = AIConversationMode.GENERAL
    include_personal_context: bool = True
    document_id: UUID | None = None
    camp_search: str | None = Field(default=None, max_length=100)
    requested_patient_id: UUID | None = None


class AIChatResponse(BaseModel):
    """Structured AI response with clinical safety, provider, and provenance flags."""

    conversation: AIConversationSummary
    user_message: AIMessageItem
    assistant_message: AIMessageItem
    provider_status: str
    fallback_used: bool
    safety_flag: AISafetyFlag
    emergency_guidance_triggered: bool = False


class AIUsageSummaryResponse(BaseModel):
    """De-identified usage counters for the authenticated user (zero prompt logging)."""

    total_requests: int
    live_ai_requests: int
    fallback_or_degraded_requests: int
    emergency_interceptions: int
    safety_guardrail_interceptions: int
    error_requests: int
    total_input_tokens: int
    total_output_tokens: int
    retention_days: int
    recent_events: list[dict]
