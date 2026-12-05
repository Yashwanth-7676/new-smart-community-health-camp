"""Tests for Admin-Assisted Password Recovery and forced password change."""

from datetime import UTC, datetime

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.rate_limit import auth_rate_limiter
from app.core.security import hash_password
from app.models.auth import AuthAuditLog, RefreshSession
from app.models.user import AccountStatus, PatientProfile, User, UserRole


async def _create_user(
    db_session: AsyncSession,
    *,
    email: str,
    full_name: str,
    role: UserRole,
    password: str = "InitialPass#123",
    patient_code: str | None = None,
) -> User:
    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
        role=role,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(user)
    await db_session.flush()
    if role == UserRole.PATIENT and patient_code:
        db_session.add(
            PatientProfile(
                user_id=user.id,
                patient_code=patient_code,
                city="Bengaluru",
            )
        )
    await db_session.commit()
    await db_session.refresh(user)
    return user


async def _login_headers(client: AsyncClient, email: str, password: str) -> dict[str, str]:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_resend_config_removed_from_settings() -> None:
    """Resend provider settings must not exist in application configuration."""
    settings = Settings()
    assert not hasattr(settings, "email_provider")
    assert not hasattr(settings, "resend_api_key")


async def test_admin_assisted_patient_password_reset_full_flow(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Admin resets patient password -> sessions revoked -> patient forced to change password."""
    auth_rate_limiter.clear()
    admin = await _create_user(
        db_session,
        email="admin.recovery@example.com",
        full_name="System Admin",
        role=UserRole.ADMIN,
    )
    patient = await _create_user(
        db_session,
        email="patient.recovery@example.com",
        full_name="Recovery Patient",
        role=UserRole.PATIENT,
        patient_code="PAT-REC-001",
    )

    # Patient logs in first to establish an active refresh session
    patient_login = await client.post(
        "/api/auth/login",
        json={
            "email": patient.email,
            "password": "InitialPass#123",
            "remember_me": False,
        },
    )
    assert patient_login.status_code == 200
    assert patient_login.json()["user"]["must_change_password"] is False

    admin_headers = await _login_headers(client, admin.email, "InitialPass#123")

    reset_resp = await client.post(
        f"/api/admin/users/{patient.id}/reset-password",
        headers=admin_headers,
    )
    assert reset_resp.status_code == 200, reset_resp.text
    reset_data = reset_resp.json()
    temp_password = reset_data["temporary_password"]
    assert len(temp_password) >= 12
    assert reset_data["must_change_password"] is True
    assert reset_data["user_id"] == str(patient.id)

    # All prior refresh sessions for the patient must be revoked
    active_sessions = (
        await db_session.execute(
            select(RefreshSession).where(
                RefreshSession.user_id == patient.id,
                RefreshSession.revoked_at.is_(None),
            )
        )
    ).scalars().all()
    assert len(active_sessions) == 0

    # Patient cannot log in with old password anymore
    old_login = await client.post(
        "/api/auth/login",
        json={
            "email": patient.email,
            "password": "InitialPass#123",
            "remember_me": False,
        },
    )
    assert old_login.status_code == 401

    # Patient logs in with temporary password and sees must_change_password=True
    temp_login = await client.post(
        "/api/auth/login",
        json={
            "email": patient.email,
            "password": temp_password,
            "remember_me": False,
        },
    )
    assert temp_login.status_code == 200, temp_login.text
    temp_login_data = temp_login.json()
    assert temp_login_data["user"]["must_change_password"] is True

    # Patient changes password via /api/auth/change-password
    change_resp = await client.post(
        "/api/auth/change-password",
        headers={"Authorization": f"Bearer {temp_login_data['access_token']}"},
        json={
            "current_password": temp_password,
            "new_password": "NewPrivatePass#999",
            "confirm_password": "NewPrivatePass#999",
        },
    )
    assert change_resp.status_code == 200, change_resp.text
    changed_data = change_resp.json()
    assert changed_data["user"]["must_change_password"] is False

    # Temporary password no longer works; new password works
    stale_temp_login = await client.post(
        "/api/auth/login",
        json={
            "email": patient.email,
            "password": temp_password,
            "remember_me": False,
        },
    )
    assert stale_temp_login.status_code == 401

    new_login = await client.post(
        "/api/auth/login",
        json={
            "email": patient.email,
            "password": "NewPrivatePass#999",
            "remember_me": False,
        },
    )
    assert new_login.status_code == 200
    assert new_login.json()["user"]["must_change_password"] is False

    # Audit logs recorded both ADMIN_PASSWORD_RESET and PASSWORD_CHANGED
    audit_actions = (
        await db_session.execute(
            select(AuthAuditLog.action).where(
                AuthAuditLog.resource_id == str(patient.id)
            )
        )
    ).scalars().all()
    assert "ADMIN_PASSWORD_RESET" in audit_actions
    assert "PASSWORD_CHANGED" in audit_actions


async def test_patient_cannot_reset_other_accounts_and_admin_cannot_reset_non_patient(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Only ADMIN can invoke reset-password, and only for PATIENT accounts."""
    auth_rate_limiter.clear()
    admin = await _create_user(
        db_session,
        email="admin.rbac@example.com",
        full_name="RBAC Admin",
        role=UserRole.ADMIN,
    )
    patient_a = await _create_user(
        db_session,
        email="patient.a@example.com",
        full_name="Patient A",
        role=UserRole.PATIENT,
        patient_code="PAT-RBAC-001",
    )
    patient_b = await _create_user(
        db_session,
        email="patient.b@example.com",
        full_name="Patient B",
        role=UserRole.PATIENT,
        patient_code="PAT-RBAC-002",
    )
    doctor = await _create_user(
        db_session,
        email="doctor.rbac@example.com",
        full_name="Doctor RBAC",
        role=UserRole.DOCTOR,
    )

    patient_headers = await _login_headers(client, patient_a.email, "InitialPass#123")
    forbidden_patient_reset = await client.post(
        f"/api/admin/users/{patient_b.id}/reset-password",
        headers=patient_headers,
    )
    assert forbidden_patient_reset.status_code == 403

    admin_headers = await _login_headers(client, admin.email, "InitialPass#123")
    forbidden_doctor_reset = await client.post(
        f"/api/admin/users/{doctor.id}/reset-password",
        headers=admin_headers,
    )
    assert forbidden_doctor_reset.status_code == 403
