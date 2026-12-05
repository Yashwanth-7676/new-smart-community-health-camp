"""Tests for secure initial Admin CLI provisioning and RBAC verification."""

from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

import scripts.provision_admin as provision_mod
from app.core.rate_limit import auth_rate_limiter
from app.core.security import hash_password, verify_password
from app.models.auth import AuthAuditLog
from app.models.user import AccountStatus, User, UserRole


async def test_provision_admin_creates_active_admin_with_audit_and_is_idempotent(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Provisioning creates an active Argon2id ADMIN, logs audit, and is safe to rerun."""
    auth_rate_limiter.clear()
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    monkeypatch.setattr(provision_mod, "AsyncSessionLocal", session_factory)

    admin_email = "initial.admin@example.com"
    admin_pass = "AdminInit#2026!"

    created = await provision_mod.provision_admin_cli(
        admin_email,
        "Initial System Admin",
        admin_pass,
        dispose_on_exit=False,
    )
    assert created.role == UserRole.ADMIN
    assert created.account_status == AccountStatus.ACTIVE
    assert created.is_email_verified is True
    assert created.password_hash != admin_pass
    assert verify_password(admin_pass, created.password_hash) is True

    # Audit log recorded
    audit = (
        await db_session.execute(
            select(AuthAuditLog).where(
                AuthAuditLog.action == "ADMIN_PROVISIONED_CLI",
                AuthAuditLog.actor_id == created.id,
            )
        )
    ).scalar_one_or_none()
    assert audit is not None

    # Safe to rerun (idempotent)
    rerun = await provision_mod.provision_admin_cli(
        admin_email,
        "Initial System Admin",
        admin_pass,
        dispose_on_exit=False,
    )
    assert rerun.id == created.id

    # Admin can log in via /api/auth/login and access Admin API
    login_resp = await client.post(
        "/api/auth/login",
        json={"email": admin_email, "password": admin_pass},
    )
    assert login_resp.status_code == 200, login_resp.text
    token = login_resp.json()["access_token"]
    assert login_resp.json()["user"]["role"] == "ADMIN"

    admin_overview = await client.get(
        "/api/admin/overview",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert admin_overview.status_code == 200


async def test_provision_admin_refuses_non_admin_user_and_invalid_inputs(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Refuses to promote an existing Patient account and rejects invalid email/password."""
    session_factory = async_sessionmaker(
        bind=db_session.bind,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )
    monkeypatch.setattr(provision_mod, "AsyncSessionLocal", session_factory)

    db_session.add(
        User(
            email="existing.patient@example.com",
            password_hash=hash_password("PatPass#2026!"),
            full_name="Existing Patient",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=datetime.now(UTC),
        )
    )
    await db_session.commit()

    with pytest.raises(SystemExit, match="PATIENT"):
        await provision_mod.provision_admin_cli(
            "existing.patient@example.com",
            "Existing Patient",
            "AdminInit#2026!",
            dispose_on_exit=False,
        )

    with pytest.raises(SystemExit, match="Invalid email"):
        await provision_mod.provision_admin_cli(
            "not-an-email",
            "Bad Email",
            "AdminInit#2026!",
            dispose_on_exit=False,
        )

    with pytest.raises(SystemExit, match="Password does not meet security policy"):
        await provision_mod.provision_admin_cli(
            "weak.admin@example.com",
            "Weak Admin",
            "weak",
            dispose_on_exit=False,
        )


async def test_provision_admin_handles_connection_refused_without_exposing_secrets(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Connection errors exit cleanly with sanitized target and never leak passwords."""
    from app.core.config import Settings

    fake_settings = Settings(
        database_url="postgresql+asyncpg://schcms:super_secret_pw@localhost:5432/schcms"
    )
    monkeypatch.setattr(provision_mod, "get_settings", lambda: fake_settings)

    class _BrokenSessionCM:
        async def __aenter__(self):
            raise ConnectionRefusedError("[WinError 1225] Connection refused")

        async def __aexit__(self, *_args):
            return False

    monkeypatch.setattr(provision_mod, "AsyncSessionLocal", lambda: _BrokenSessionCM())

    with pytest.raises(SystemExit) as exc_info:
        await provision_mod.provision_admin_cli(
            "admin@example.com",
            "Admin User",
            "AdminInit#2026!",
            dispose_on_exit=False,
        )
    msg = str(exc_info.value)
    assert "ConnectionRefusedError" in msg
    assert "postgresql+asyncpg://localhost:5432/schcms" in msg
    assert "super_secret_pw" not in msg
    assert "AdminInit#2026!" not in msg
