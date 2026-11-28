"""Audit logging helper for authentication and sensitive RBAC events."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import AuthAuditLog


async def record_audit(
    db: AsyncSession,
    *,
    action: str,
    resource_type: str,
    outcome: str,
    actor_id: UUID | None = None,
    actor_role: str | None = None,
    resource_id: str | None = None,
    ip_address: str | None = None,
    detail: str | None = None,
) -> None:
    """Append an immutable audit log entry inside the current session."""
    entry = AuthAuditLog(
        actor_id=actor_id,
        actor_role=actor_role,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        outcome=outcome,
        ip_address=ip_address,
        detail=detail[:255] if detail else None,
    )
    db.add(entry)
