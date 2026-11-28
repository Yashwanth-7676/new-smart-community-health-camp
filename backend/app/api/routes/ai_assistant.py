"""Authenticated AI Healthcare Assistant routes with strict ownership & clinical safety."""

import json
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.ai_assistant import (
    AICapabilitiesResponse,
    AIChatRequest,
    AIChatResponse,
    AIConversationCreateRequest,
    AIConversationDetailResponse,
    AIConversationSummary,
    AIConversationUpdateRequest,
    AIUsageSummaryResponse,
)
from app.schemas.common import MessageResponse
from app.services.ai_provider import AIProviderClient, get_ai_provider_client
from app.services.ai_service import (
    build_capabilities_response,
    clear_ai_conversations,
    create_ai_conversation,
    delete_ai_conversation,
    get_ai_conversation_detail,
    get_ai_usage_summary,
    handle_ai_chat,
    list_ai_conversations,
    rename_ai_conversation,
)

router = APIRouter(prefix="/ai", tags=["AI Healthcare Assistant"])


def get_ai_client_dep(settings: Annotated[Settings, Depends(get_settings)]) -> AIProviderClient:
    """Resolve provider-independent AI client from runtime settings."""
    return get_ai_provider_client(settings)


@router.get("/capabilities", response_model=AICapabilitiesResponse)
async def ai_capabilities_route(
    current_user: Annotated[User, Depends(require_active_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AICapabilitiesResponse:
    """Return role permissions, retention policy, and honest provider availability (no keys)."""
    return build_capabilities_response(current_user, settings)


@router.post("/chat", response_model=AIChatResponse)
async def ai_chat_route(
    payload: AIChatRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    provider_client: Annotated[AIProviderClient, Depends(get_ai_client_dep)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AIChatResponse:
    """Execute one authenticated, safety-guarded AI assistant interaction."""
    ip = request.client.host if request.client else None
    return await handle_ai_chat(
        db,
        current_user,
        payload,
        provider_client=provider_client,
        settings=settings,
        ip_address=ip,
    )


@router.post("/chat/stream")
async def ai_chat_stream_route(
    payload: AIChatRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    provider_client: Annotated[AIProviderClient, Depends(get_ai_client_dep)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> StreamingResponse:
    """SSE stream emitting verified metadata, incremental text chunks, and final completion."""
    ip = request.client.host if request.client else None
    result = await handle_ai_chat(
        db,
        current_user,
        payload,
        provider_client=provider_client,
        settings=settings,
        ip_address=ip,
    )

    async def stream_events() -> AsyncIterator[str]:
        meta = json.dumps(
            {
                "type": "meta",
                "conversation_id": str(result.conversation.id),
                "provider_status": result.provider_status,
                "fallback_used": result.fallback_used,
                "safety_flag": result.safety_flag.value,
                "emergency_guidance_triggered": result.emergency_guidance_triggered,
            }
        )
        yield f"data: {meta}\n\n"

        text = result.assistant_message.content
        chunk_size = 48
        for i in range(0, len(text), chunk_size):
            chunk_payload = json.dumps({"type": "chunk", "delta": text[i : i + chunk_size]})
            yield f"data: {chunk_payload}\n\n"

        done_payload = json.dumps(
            {
                "type": "done",
                "response": result.model_dump(mode="json"),
            }
        )
        yield f"data: {done_payload}\n\n"

    return StreamingResponse(
        stream_events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/conversations", response_model=list[AIConversationSummary])
async def ai_list_conversations_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AIConversationSummary]:
    """List conversations belonging strictly to the authenticated user."""
    return await list_ai_conversations(db, current_user)


@router.post(
    "/conversations",
    response_model=AIConversationSummary,
    status_code=status.HTTP_201_CREATED,
)
async def ai_create_conversation_route(
    payload: AIConversationCreateRequest,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AIConversationSummary:
    """Start a new conversation thread for the authenticated user."""
    return await create_ai_conversation(
        db,
        current_user,
        title=payload.title,
        context_mode=payload.context_mode,
        settings=settings,
    )


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetailResponse)
async def ai_get_conversation_route(
    conversation_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AIConversationDetailResponse:
    """Retrieve one conversation thread belonging strictly to the authenticated user."""
    ip = request.client.host if request.client else None
    return await get_ai_conversation_detail(db, current_user, conversation_id, ip)


@router.patch("/conversations/{conversation_id}", response_model=AIConversationSummary)
async def ai_rename_conversation_route(
    conversation_id: UUID,
    payload: AIConversationUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AIConversationSummary:
    """Rename an owned conversation."""
    ip = request.client.host if request.client else None
    return await rename_ai_conversation(db, current_user, conversation_id, payload.title, ip)


@router.delete("/conversations/{conversation_id}", response_model=MessageResponse)
async def ai_delete_conversation_route(
    conversation_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Delete an owned conversation."""
    ip = request.client.host if request.client else None
    await delete_ai_conversation(db, current_user, conversation_id, ip)
    return MessageResponse(message="Conversation deleted.")


@router.delete("/conversations", response_model=MessageResponse)
async def ai_clear_conversations_route(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Clear all active conversation threads belonging to the authenticated user."""
    ip = request.client.host if request.client else None
    cleared = await clear_ai_conversations(db, current_user, ip)
    return MessageResponse(message=f"Cleared {cleared} conversation(s).")


@router.get("/usage", response_model=AIUsageSummaryResponse)
async def ai_usage_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AIUsageSummaryResponse:
    """Return de-identified AI usage & safety summary for the authenticated user."""
    return await get_ai_usage_summary(db, current_user)
