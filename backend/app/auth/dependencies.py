"""Authentication and RBAC request dependencies."""

import secrets
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import AccountStatus, ApprovalStatus, User, UserRole
from app.services.audit_service import record_audit

bearer_scheme = HTTPBearer(auto_error=False)

CSRF_COOKIE_NAME = "schcms_csrf"
REFRESH_COOKIE_NAME = "schcms_refresh"


async def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """Authenticate Bearer JWT and load the active User with role profiles."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = UUID(str(payload["sub"]))
    except (jwt.PyJWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    stmt = (
        select(User)
        .options(
            selectinload(User.patient_profile),
            selectinload(User.doctor_profile),
            selectinload(User.organizer_profile),
            selectinload(User.volunteer_profile),
        )
        .where(User.id == user_id)
    )
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    token_ver = payload.get("ver")
    if token_ver is not None and token_ver != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been revoked. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.account_status in (AccountStatus.SUSPENDED, AccountStatus.REJECTED):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account is {user.account_status.value.lower()}.",
        )

    if (
        user.is_demo
        and request.method not in ("GET", "HEAD", "OPTIONS")
        and request.url.path not in ("/api/auth/logout", "/api/auth/refresh")
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo mode is read-only. Changes cannot be saved in demonstration mode.",
        )

    return user


def require_roles(*allowed_roles: UserRole):
    """Build a FastAPI dependency enforcing server-side role authorization."""

    async def _role_guard(
        request: Request,
        current_user: Annotated[User, Depends(get_current_user)],
        db: Annotated[AsyncSession, Depends(get_db)],
    ) -> User:
        if current_user.role not in allowed_roles:
            await record_audit(
                db,
                action="RBAC_ACCESS_DENIED",
                resource_type="endpoint",
                resource_id=request.url.path,
                outcome="DENIED",
                actor_id=current_user.id,
                actor_role=current_user.role.value,
                ip_address=request.client.host if request.client else None,
                detail=f"Required one of {[r.value for r in allowed_roles]}",
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this resource.",
            )
        return current_user

    return _role_guard


async def require_verified_doctor(
    current_user: Annotated[User, Depends(require_roles(UserRole.DOCTOR))],
) -> User:
    """Require an active, email-verified, admin-verified Doctor account."""
    profile = current_user.doctor_profile
    if (
        current_user.account_status != AccountStatus.ACTIVE
        or profile is None
        or profile.verification_status != ApprovalStatus.APPROVED
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Doctor credentials must be verified by an administrator.",
        )
    return current_user


async def require_approved_organizer(
    current_user: Annotated[User, Depends(require_roles(UserRole.ORGANIZER))],
) -> User:
    """Require an active, email-verified, admin-approved Organizer account."""
    profile = current_user.organizer_profile
    if (
        current_user.account_status != AccountStatus.ACTIVE
        or profile is None
        or profile.approval_status != ApprovalStatus.APPROVED
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Organizer account is pending administrator approval.",
        )
    return current_user


async def require_active_user(
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Require an ACTIVE account status."""
    if current_user.account_status != AccountStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Account status is {current_user.account_status.value}.",
        )
    return current_user


def verify_csrf_double_submit(
    csrf_cookie: Annotated[str | None, Cookie(alias=CSRF_COOKIE_NAME)] = None,
    x_csrf_token: Annotated[str | None, Header(alias="X-CSRF-Token")] = None,
) -> None:
    """Enforce constant-time double-submit CSRF validation on cookie-auth endpoints."""
    if (
        not csrf_cookie
        or not x_csrf_token
        or not secrets.compare_digest(csrf_cookie, x_csrf_token)
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed.",
        )
