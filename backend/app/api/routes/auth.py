"""Authentication API endpoints: register, login, refresh, logout, verify, recovery."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import (
    CSRF_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    get_current_user,
    verify_csrf_double_submit,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import auth_rate_limiter
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    DemoLoginRequest,
    ForgotPasswordRequest,
    LoginRequest,
    RegisterRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    UserResponse,
    VerifyEmailRequest,
)
from app.schemas.common import MessageResponse
from app.services.auth_service import (
    authenticate_user,
    change_authenticated_user_password,
    register_user,
    request_password_reset,
    resend_verification_email,
    reset_user_password,
    revoke_refresh_session,
    rotate_refresh_session,
    to_user_response,
    verify_user_email,
)
from app.services.demo_service import authenticate_demo_user
from app.services.email_service import EmailService, get_email_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_auth_cookies(
    response: Response,
    settings: Settings,
    raw_refresh: str,
    csrf_token: str,
    max_age_seconds: int,
) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_refresh,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/auth",
        max_age=max_age_seconds,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=max_age_seconds,
    )


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/api/auth",
        secure=settings.cookie_secure,
        samesite="lax",
    )
    response.delete_cookie(
        key=CSRF_COOKIE_NAME,
        path="/",
        secure=settings.cookie_secure,
        samesite="lax",
    )


@router.post(
    "/register",
    response_model=RegisterResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(
    request: Request,
    payload: RegisterRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    mailer: Annotated[EmailService, Depends(get_email_service)],
) -> RegisterResponse:
    """Register a Patient, Doctor, Organizer, or Volunteer."""
    ip = request.client.host if request.client else "unknown"
    await auth_rate_limiter.check_async(f"register:{ip}", limit=12, window_seconds=60)
    return await register_user(db, payload, settings, mailer, ip)


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    """Authenticate user credentials and issue access JWT + HttpOnly refresh cookie."""
    ip = request.client.host if request.client else "unknown"
    normalized_email = payload.email.strip().lower()
    await auth_rate_limiter.check_async(
        f"login:ip:{ip}",
        limit=settings.login_rate_limit_attempts * 2,
        window_seconds=settings.login_rate_limit_window_seconds,
    )
    await auth_rate_limiter.check_async(
        f"login:acct:{normalized_email}",
        limit=settings.login_rate_limit_attempts,
        window_seconds=settings.login_rate_limit_window_seconds,
    )
    token_resp, raw_refresh, csrf_token, max_age = await authenticate_user(
        db, payload, settings, ip
    )
    _set_auth_cookies(response, settings, raw_refresh, csrf_token, max_age)
    return token_resp


@router.post("/demo-login", response_model=AuthTokenResponse)
async def demo_login(
    request: Request,
    response: Response,
    payload: DemoLoginRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    """Authenticate an isolated demonstration account for non-Admin roles."""
    ip = request.client.host if request.client else "unknown"
    await auth_rate_limiter.check_async(
        f"demo-login:ip:{ip}",
        limit=20,
        window_seconds=60,
    )
    token_resp, raw_refresh, csrf_token, max_age = await authenticate_demo_user(
        db, payload.role, settings, ip
    )
    _set_auth_cookies(response, settings, raw_refresh, csrf_token, max_age)
    return token_resp


@router.post(
    "/refresh",
    response_model=AuthTokenResponse,
    dependencies=[Depends(verify_csrf_double_submit)],
)
async def refresh_session(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE_NAME)] = None,
) -> AuthTokenResponse:
    """Rotate refresh cookie and issue a new short-lived access token."""
    if not refresh_cookie:
        from fastapi import HTTPException

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh cookie missing.",
        )
    ip = request.client.host if request.client else None
    token_resp, new_refresh, new_csrf, max_age = await rotate_refresh_session(
        db, refresh_cookie, settings, ip
    )
    _set_auth_cookies(response, settings, new_refresh, new_csrf, max_age)
    return token_resp


@router.post(
    "/logout",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf_double_submit)],
)
async def logout(
    request: Request,
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE_NAME)] = None,
) -> MessageResponse:
    """Revoke refresh session and clear authentication cookies."""
    ip = request.client.host if request.client else None
    await revoke_refresh_session(db, refresh_cookie, ip)
    _clear_auth_cookies(response, settings)
    return MessageResponse(message="Logged out successfully.")


@router.get("/me", response_model=UserResponse)
async def get_me(
    current_user: Annotated[User, Depends(get_current_user)],
) -> UserResponse:
    """Return currently authenticated user profile and dashboard route."""
    return to_user_response(current_user)


@router.post("/verify-email", response_model=UserResponse)
async def verify_email(
    request: Request,
    payload: VerifyEmailRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """Verify email address using single-use verification token."""
    ip = request.client.host if request.client else None
    return await verify_user_email(db, payload.token, ip)


@router.post("/resend-verification", response_model=MessageResponse)
async def resend_verification(
    request: Request,
    payload: ResendVerificationRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    mailer: Annotated[EmailService, Depends(get_email_service)],
) -> MessageResponse:
    """Resend verification email (rate-limited, non-enumerating response)."""
    ip = request.client.host if request.client else "unknown"
    await auth_rate_limiter.check_async(f"resend:{ip}", limit=5, window_seconds=60)
    await resend_verification_email(db, payload.email, settings, mailer)
    return MessageResponse(
        message="If an unverified account exists for this email, a verification link was sent."
    )


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(
    request: Request,
    payload: ForgotPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    mailer: Annotated[EmailService, Depends(get_email_service)],
) -> MessageResponse:
    """Initiate password recovery (rate-limited, non-enumerating response)."""
    ip = request.client.host if request.client else "unknown"
    await auth_rate_limiter.check_async(f"forgot:{ip}", limit=5, window_seconds=60)
    await request_password_reset(db, payload.email, settings, mailer, ip)
    return MessageResponse(
        message="If an account with that email exists, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(
    request: Request,
    payload: ResetPasswordRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Reset password via valid recovery token and revoke existing sessions."""
    ip = request.client.host if request.client else None
    await reset_user_password(db, payload.token, payload.new_password, ip)
    return MessageResponse(
        message="Password reset complete. Please sign in with your new password."
    )


@router.post("/change-password", response_model=AuthTokenResponse)
async def change_password(
    request: Request,
    response: Response,
    payload: ChangePasswordRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthTokenResponse:
    """Allow an authenticated user to change their password and clear must_change_password."""
    ip = request.client.host if request.client else None
    token_resp, raw_refresh, csrf_token, max_age = await change_authenticated_user_password(
        db,
        current_user=current_user,
        current_password=payload.current_password,
        new_password=payload.new_password,
        settings=settings,
        ip_address=ip,
    )
    _set_auth_cookies(response, settings, raw_refresh, csrf_token, max_age)
    return token_resp
