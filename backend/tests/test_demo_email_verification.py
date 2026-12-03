"""Tests for configurable email verification in demo mode vs verification-required mode."""

from datetime import UTC, datetime
from unittest.mock import MagicMock

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.rate_limit import auth_rate_limiter
from app.core.security import hash_password
from app.main import app
from app.models.auth import TokenPurpose, VerificationToken
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService, get_email_service


def _demo_prod_settings(*, require_email_verification: bool | None) -> Settings:
    return Settings(
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
        smtp_enabled=False,
        sms_provider="",
        require_email_verification=require_email_verification,
    )


async def test_demo_mode_allows_patient_and_volunteer_login_without_email_verification(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """In demo mode, patient/volunteer register active without SMTP and can log in immediately."""
    auth_rate_limiter.clear()
    demo_settings = _demo_prod_settings(require_email_verification=False)
    demo_mailer = EmailService(settings=demo_settings)
    smtp_spy = MagicMock(side_effect=AssertionError("SMTP must not be called in demo mode"))
    monkeypatch.setattr("smtplib.SMTP", smtp_spy)

    app.dependency_overrides[get_settings] = lambda: demo_settings
    app.dependency_overrides[get_email_service] = lambda: demo_mailer
    try:
        reg = await client.post(
            "/api/auth/register",
            json={
                "role": "PATIENT",
                "full_name": "Demo Patient",
                "email": "demo.patient@example.com",
                "phone": "+919876543210",
                "password": "DemoUser#2026!",
                "confirm_password": "DemoUser#2026!",
                "privacy_consent": True,
                "city": "Bengaluru",
            },
        )
        assert reg.status_code == 201, reg.text
        user_data = reg.json()["user"]
        assert user_data["is_email_verified"] is True
        assert user_data["account_status"] == "ACTIVE"
        assert user_data["role"] == "PATIENT"
        assert demo_mailer.outbox == []
        smtp_spy.assert_not_called()

        # Password hashing & wrong-password rejection still enforced
        bad_login = await client.post(
            "/api/auth/login",
            json={"email": "demo.patient@example.com", "password": "WrongPassword#1"},
        )
        assert bad_login.status_code == 401

        login = await client.post(
            "/api/auth/login",
            json={"email": "demo.patient@example.com", "password": "DemoUser#2026!"},
        )
        assert login.status_code == 200, login.text
        token = login.json()["access_token"]

        # RBAC preserved: patient can access patient endpoints, cannot access admin endpoints
        me_resp = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert me_resp.status_code == 200
        admin_resp = await client.get(
            "/api/admin/overview", headers={"Authorization": f"Bearer {token}"}
        )
        assert admin_resp.status_code == 403

        # Volunteer registration in demo mode also activates immediately without SMTP
        vol_reg = await client.post(
            "/api/auth/register",
            json={
                "role": "VOLUNTEER",
                "full_name": "Demo Volunteer",
                "email": "demo.volunteer@example.com",
                "phone": "+919876543219",
                "password": "DemoUser#2026!",
                "confirm_password": "DemoUser#2026!",
                "privacy_consent": True,
                "experience_summary": "Triage desk support",
                "availability": "Weekends",
            },
        )
        assert vol_reg.status_code == 201, vol_reg.text
        vol_data = vol_reg.json()["user"]
        assert vol_data["is_email_verified"] is True
        assert vol_data["account_status"] == "ACTIVE"
        assert vol_data["role"] == "VOLUNTEER"
        assert demo_mailer.outbox == []
        smtp_spy.assert_not_called()

        vol_login = await client.post(
            "/api/auth/login",
            json={"email": "demo.volunteer@example.com", "password": "DemoUser#2026!"},
        )
        assert vol_login.status_code == 200, vol_login.text

        # No verification tokens were created
        tokens = (
            await db_session.execute(
                select(VerificationToken).where(
                    VerificationToken.purpose == TokenPurpose.EMAIL_VERIFY
                )
            )
        ).scalars().all()
        assert tokens == []
    finally:
        app.dependency_overrides.pop(get_settings, None)
        app.dependency_overrides.pop(get_email_service, None)


async def test_demo_mode_preserves_doctor_approval_and_blocks_public_admin(
    client: AsyncClient,
) -> None:
    """Demo mode still requires admin approval for doctors and blocks public ADMIN registration."""
    auth_rate_limiter.clear()
    demo_settings = _demo_prod_settings(require_email_verification=False)
    demo_mailer = EmailService(settings=demo_settings)

    app.dependency_overrides[get_settings] = lambda: demo_settings
    app.dependency_overrides[get_email_service] = lambda: demo_mailer
    try:
        admin_reg = await client.post(
            "/api/auth/register",
            json={
                "role": "ADMIN",
                "full_name": "Blocked Admin",
                "email": "blocked.admin@example.com",
                "phone": "+919876543211",
                "password": "DemoUser#2026!",
                "confirm_password": "DemoUser#2026!",
                "privacy_consent": True,
            },
        )
        assert admin_reg.status_code == 403

        doc_reg = await client.post(
            "/api/auth/register",
            json={
                "role": "DOCTOR",
                "full_name": "Dr. Demo Pending",
                "email": "demo.doctor@example.com",
                "phone": "+919876543212",
                "password": "DemoUser#2026!",
                "confirm_password": "DemoUser#2026!",
                "privacy_consent": True,
                "license_number": "DEMO-MED-9001",
                "qualifications": "MBBS",
                "specialization": "General Medicine",
            },
        )
        assert doc_reg.status_code == 201, doc_reg.text
        doc_user = doc_reg.json()["user"]
        assert doc_user["is_email_verified"] is True
        assert doc_user["account_status"] == "PENDING_APPROVAL"

        doc_login = await client.post(
            "/api/auth/login",
            json={"email": "demo.doctor@example.com", "password": "DemoUser#2026!"},
        )
        assert doc_login.status_code == 200
        doc_token = doc_login.json()["access_token"]
        doc_overview = await client.get(
            "/api/doctor/overview", headers={"Authorization": f"Bearer {doc_token}"}
        )
        assert doc_overview.status_code == 403
    finally:
        app.dependency_overrides.pop(get_settings, None)
        app.dependency_overrides.pop(get_email_service, None)


async def test_demo_mode_activates_existing_unverified_user_on_login(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Existing PENDING_VERIFICATION patient activates on login when demo mode is enabled."""
    auth_rate_limiter.clear()
    db_session.add(
        User(
            email="legacy.unverified@example.com",
            password_hash=hash_password("DemoUser#2026!"),
            full_name="Legacy Unverified",
            role=UserRole.PATIENT,
            account_status=AccountStatus.PENDING_VERIFICATION,
            is_email_verified=False,
            privacy_consent_at=datetime.now(UTC),
        )
    )
    await db_session.commit()

    demo_settings = _demo_prod_settings(require_email_verification=False)
    app.dependency_overrides[get_settings] = lambda: demo_settings
    try:
        login = await client.post(
            "/api/auth/login",
            json={"email": "legacy.unverified@example.com", "password": "DemoUser#2026!"},
        )
        assert login.status_code == 200, login.text
        assert login.json()["user"]["is_email_verified"] is True
        assert login.json()["user"]["account_status"] == "ACTIVE"
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_production_default_still_requires_email_verification(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """When require_email_verification is unset in production, verification remains required."""
    auth_rate_limiter.clear()
    prod_settings = _demo_prod_settings(require_email_verification=None)
    assert prod_settings.email_verification_required is True
    prod_mailer = EmailService(settings=prod_settings)

    app.dependency_overrides[get_settings] = lambda: prod_settings
    app.dependency_overrides[get_email_service] = lambda: prod_mailer
    try:
        reg = await client.post(
            "/api/auth/register",
            json={
                "role": "PATIENT",
                "full_name": "Prod Patient",
                "email": "prod.patient@example.com",
                "phone": "+919876543213",
                "password": "ProdUser#2026!",
                "confirm_password": "ProdUser#2026!",
                "privacy_consent": True,
            },
        )
        assert reg.status_code == 201, reg.text
        user_data = reg.json()["user"]
        assert user_data["is_email_verified"] is False
        assert user_data["account_status"] == "PENDING_VERIFICATION"

        tokens = (
            await db_session.execute(
                select(VerificationToken).where(
                    VerificationToken.purpose == TokenPurpose.EMAIL_VERIFY
                )
            )
        ).scalars().all()
        assert len(tokens) == 1
    finally:
        app.dependency_overrides.pop(get_settings, None)
        app.dependency_overrides.pop(get_email_service, None)
