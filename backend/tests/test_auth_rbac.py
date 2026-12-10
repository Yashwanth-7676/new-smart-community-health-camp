"""Comprehensive Step 06 tests for authentication, RBAC, and clinical record isolation."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import hash_password, hash_token
from app.main import app
from app.models.auth import RefreshSession, VerificationToken
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "PulseCamp#2026"


async def _register_and_verify(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> dict:
    payload = {
        "role": role,
        "full_name": full_name,
        "email": email,
        "phone": "+15550101234",
        "password": STRONG_PASS,
        "confirm_password": STRONG_PASS,
        "privacy_consent": True,
        **(extra or {}),
    }
    resp = await client.post("/api/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    verify_token = mailer.outbox[-1].token_preview
    assert verify_token is not None

    verify_resp = await client.post("/api/auth/verify-email", json={"token": verify_token})
    assert verify_resp.status_code == 200, verify_resp.text
    return verify_resp.json()


async def _login(
    client: AsyncClient, email: str, password: str = STRONG_PASS
) -> tuple[str, dict]:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return data["access_token"], data


async def _seed_admin(db_session: AsyncSession, email: str = "admin@schcms-demo.org") -> User:
    admin = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name="System Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(admin)
    await db_session.commit()
    return admin


async def test_public_admin_registration_blocked(client: AsyncClient) -> None:
    """Public registration endpoint must reject ADMIN role."""
    resp = await client.post(
        "/api/auth/register",
        json={
            "role": "ADMIN",
            "full_name": "Rogue Admin",
            "email": "rogue@example.com",
            "phone": "+15550109999",
            "password": STRONG_PASS,
            "confirm_password": STRONG_PASS,
            "privacy_consent": True,
        },
    )
    assert resp.status_code == 403


async def test_development_registration_skips_email_verification(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Local development accounts activate without verification email delivery."""
    app.dependency_overrides[get_settings] = lambda: Settings(app_env="development")
    response = await client.post(
        "/api/auth/register",
        json={
            "role": "PATIENT",
            "full_name": "Local Patient",
            "email": "local.patient@example.com",
            "phone": "+15550109998",
            "password": STRONG_PASS,
            "confirm_password": STRONG_PASS,
            "privacy_consent": True,
        },
    )

    assert response.status_code == 201, response.text
    user_data = response.json()["user"]
    assert user_data["is_email_verified"] is True
    assert user_data["account_status"] == "ACTIVE"
    assert user_data["dashboard_path"] == "/dashboard/patient"
    assert test_mailer.outbox == []

    verification_tokens = await db_session.execute(
        select(VerificationToken).where(VerificationToken.user_id == UUID(user_data["id"]))
    )
    assert verification_tokens.scalar_one_or_none() is None


async def test_development_login_activates_existing_unverified_account(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Existing local accounts created before the bypass can still sign in."""
    user = User(
        email="local.pending@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Local Pending Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.PENDING_VERIFICATION,
        is_email_verified=False,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(user)
    await db_session.commit()

    app.dependency_overrides[get_settings] = lambda: Settings(app_env="development")
    response = await client.post(
        "/api/auth/login",
        json={"email": user.email, "password": STRONG_PASS},
    )

    assert response.status_code == 200, response.text
    user_data = response.json()["user"]
    assert user_data["is_email_verified"] is True
    assert user_data["account_status"] == "ACTIVE"
    assert user_data["dashboard_path"] == "/dashboard/patient"


async def test_password_policy_and_duplicate_email(
    client: AsyncClient, test_mailer: EmailService
) -> None:
    """Weak passwords fail validation; duplicate emails return 409."""
    weak_resp = await client.post(
        "/api/auth/register",
        json={
            "role": "PATIENT",
            "full_name": "Weak Pass User",
            "email": "weak@example.com",
            "phone": "+15550100001",
            "password": "password",
            "confirm_password": "password",
            "privacy_consent": True,
        },
    )
    assert weak_resp.status_code == 422

    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="patient1@example.com",
        full_name="Patient One",
    )

    dup_resp = await client.post(
        "/api/auth/register",
        json={
            "role": "PATIENT",
            "full_name": "Duplicate Patient",
            "email": "PATIENT1@example.com",
            "phone": "+15550100002",
            "password": STRONG_PASS,
            "confirm_password": STRONG_PASS,
            "privacy_consent": True,
        },
    )
    assert dup_resp.status_code == 409


async def test_login_invalid_credentials_and_role_redirect(
    client: AsyncClient, test_mailer: EmailService
) -> None:
    """Successful login returns role dashboard path; invalid password returns 401."""
    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.login@example.com",
        full_name="Patient Login",
    )

    bad = await client.post(
        "/api/auth/login",
        json={"email": "pat.login@example.com", "password": "WrongPassword!9"},
    )
    assert bad.status_code == 401

    token, payload = await _login(client, "pat.login@example.com")
    assert token
    assert payload["user"]["dashboard_path"] == "/dashboard/patient"


async def test_refresh_rotation_csrf_logout_and_session_expiry(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Verify CSRF enforcement on refresh/logout, replay revocation, and expiry."""
    await _register_and_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.session@example.com",
        full_name="Volunteer Session",
        extra={"experience_summary": "Triage desk", "availability": "Weekends"},
    )
    await _login(client, "vol.session@example.com")

    # Missing CSRF header must be rejected
    no_csrf = await client.post("/api/auth/refresh")
    assert no_csrf.status_code == 403

    csrf_cookie = client.cookies.get("schcms_csrf")
    first_refresh = client.cookies.get("schcms_refresh")
    assert csrf_cookie and first_refresh

    # Valid refresh rotates token
    refreshed = await client.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["user"]["dashboard_path"] == "/dashboard/volunteer"

    # Replaying old refresh token revokes family
    client.cookies.clear()
    client.cookies.set("schcms_refresh", first_refresh, domain="test.local", path="/api/auth")
    client.cookies.set("schcms_csrf", csrf_cookie, domain="test.local", path="/")
    replay = await client.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": csrf_cookie},
    )
    assert replay.status_code == 401

    # Login again and test expired session
    client.cookies.clear()
    await _login(client, "vol.session@example.com")
    csrf2 = client.cookies.get("schcms_csrf") or ""
    refresh2 = client.cookies.get("schcms_refresh") or ""

    sess = (
        await db_session.execute(
            select(RefreshSession).where(
                RefreshSession.token_hash == hash_token(refresh2)
            )
        )
    ).scalar_one()
    sess.expires_at = datetime.now(UTC) - timedelta(minutes=5)
    await db_session.commit()

    expired_resp = await client.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": csrf2},
    )
    assert expired_resp.status_code == 401

    # Logout clears session
    await _login(client, "vol.session@example.com")
    csrf3 = client.cookies.get("schcms_csrf") or ""
    logout_resp = await client.post(
        "/api/auth/logout",
        headers={"X-CSRF-Token": csrf3},
    )
    assert logout_resp.status_code == 200


async def test_password_recovery_and_reset_revokes_sessions(
    client: AsyncClient, test_mailer: EmailService
) -> None:
    """Forgot-password + reset updates credentials and revokes prior refresh tokens."""
    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="recover@example.com",
        full_name="Recover User",
    )
    await _login(client, "recover@example.com")
    old_csrf = client.cookies.get("schcms_csrf") or ""

    forgot = await client.post(
        "/api/auth/forgot-password",
        json={"email": "recover@example.com"},
    )
    assert forgot.status_code == 200
    reset_token = test_mailer.outbox[-1].token_preview
    assert reset_token

    new_pass = "NewPulsePass#2026"
    reset = await client.post(
        "/api/auth/reset-password",
        json={
            "token": reset_token,
            "new_password": new_pass,
            "confirm_password": new_pass,
        },
    )
    assert reset.status_code == 200

    # Prior refresh session must be revoked
    stale_refresh = await client.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": old_csrf},
    )
    assert stale_refresh.status_code == 401

    # Old password fails; new password succeeds
    old_login = await client.post(
        "/api/auth/login",
        json={"email": "recover@example.com", "password": STRONG_PASS},
    )
    assert old_login.status_code == 401

    token, _ = await _login(client, "recover@example.com", password=new_pass)
    assert token


async def test_doctor_and_organizer_approval_and_rbac_matrix(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Unverified doctors and pending organizers cannot access workspaces until approved."""
    # Unauthenticated request rejected
    unauth = await client.get("/api/admin/overview")
    assert unauth.status_code == 401

    admin = await _seed_admin(db_session)
    admin_token, admin_login = await _login(client, admin.email)
    assert admin_login["user"]["dashboard_path"] == "/dashboard/admin"

    # Register & email-verify Doctor
    doc_user = await _register_and_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.pending@example.com",
        full_name="Dr. Pending",
        extra={
            "license_number": "MED-LIC-9910",
            "qualifications": "MBBS, MD",
            "specialization": "General Medicine",
            "document_reference": "REG-DOC-01",
        },
    )
    assert doc_user["account_status"] == "PENDING_APPROVAL"
    assert doc_user["dashboard_path"] == "/auth/account-status"

    doc_token, _ = await _login(client, "doc.pending@example.com")
    blocked_doc = await client.get(
        "/api/workspaces/doctor",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert blocked_doc.status_code == 403

    # Register & email-verify Organizer
    org_user = await _register_and_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.pending@example.com",
        full_name="Organizer Pending",
        extra={
            "organization_name": "Civic Health Trust",
            "organization_type": "NGO",
        },
    )
    assert org_user["account_status"] == "PENDING_APPROVAL"

    org_token, _ = await _login(client, "org.pending@example.com")
    blocked_org = await client.get(
        "/api/workspaces/organizer",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert blocked_org.status_code == 403

    # Non-admin cannot approve or provision admins
    non_admin_approve = await client.patch(
        f"/api/admin/doctors/{doc_user['id']}/verify",
        json={"decision": "APPROVED"},
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert non_admin_approve.status_code == 403

    non_admin_provision = await client.post(
        "/api/admin/admins",
        json={
            "full_name": "Blocked Admin",
            "email": "blocked.admin@example.com",
            "password": STRONG_PASS,
        },
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert non_admin_provision.status_code == 403

    # Admin verifies Doctor and approves Organizer
    approve_doc = await client.patch(
        f"/api/admin/doctors/{doc_user['id']}/verify",
        json={"decision": "APPROVED", "notes": "License verified"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert approve_doc.status_code == 200
    assert approve_doc.json()["account_status"] == "ACTIVE"
    assert approve_doc.json()["dashboard_path"] == "/dashboard/doctor"

    approve_org = await client.patch(
        f"/api/admin/organizers/{org_user['id']}/approve",
        json={"decision": "APPROVED", "notes": "Organization verified"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert approve_org.status_code == 200
    assert approve_org.json()["dashboard_path"] == "/dashboard/organizer"

    # Now Doctor & Organizer access their own workspaces, but not each other's
    ok_doc = await client.get(
        "/api/workspaces/doctor",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert ok_doc.status_code == 200

    wrong_role = await client.get(
        "/api/workspaces/organizer",
        headers={"Authorization": f"Bearer {doc_token}"},
    )
    assert wrong_role.status_code == 403

    ok_org = await client.get(
        "/api/workspaces/organizer",
        headers={"Authorization": f"Bearer {org_token}"},
    )
    assert ok_org.status_code == 200

    # Authorized Admin can provision another Admin
    new_admin = await client.post(
        "/api/admin/admins",
        json={
            "full_name": "Second Admin",
            "email": "admin2@schcms-demo.org",
            "password": STRONG_PASS,
        },
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert new_admin.status_code == 201


async def test_cross_user_medical_record_idor_prevention(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Prevent Patients, unassigned Doctors, and Volunteers from reading others' records."""
    admin = await _seed_admin(db_session, email="admin.rec@schcms-demo.org")
    admin_token, _ = await _login(client, admin.email)

    pat_a = await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.a@example.com",
        full_name="Patient A",
    )
    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.b@example.com",
        full_name="Patient B",
    )
    vol = await _register_and_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.rec@example.com",
        full_name="Volunteer Rec",
        extra={"experience_summary": "Check-in", "availability": "Sundays"},
    )
    assert vol["account_status"] == "ACTIVE"

    doc1 = await _register_and_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc1.rec@example.com",
        full_name="Doctor One",
        extra={
            "license_number": "LIC-DOC-1001",
            "qualifications": "MBBS",
            "specialization": "Family Medicine",
        },
    )
    doc2 = await _register_and_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc2.rec@example.com",
        full_name="Doctor Two",
        extra={
            "license_number": "LIC-DOC-1002",
            "qualifications": "MBBS",
            "specialization": "Pediatrics",
        },
    )

    for doc_id in (doc1["id"], doc2["id"]):
        await client.patch(
            f"/api/admin/doctors/{doc_id}/verify",
            json={"decision": "APPROVED"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )

    doc1_token, _ = await _login(client, "doc1.rec@example.com")
    doc2_token, _ = await _login(client, "doc2.rec@example.com")
    pat_a_token, _ = await _login(client, "pat.a@example.com")
    pat_b_token, _ = await _login(client, "pat.b@example.com")
    vol_token, _ = await _login(client, "vol.rec@example.com")

    # Assigned Doctor 1 creates encrypted medical record for Patient A
    created = await client.post(
        "/api/records",
        json={
            "patient_user_id": pat_a["id"],
            "record_type": "CONSULTATION",
            "title": "Camp Screening Summary",
            "summary": "Routine blood pressure check recorded as nominal.",
        },
        headers={"Authorization": f"Bearer {doc1_token}"},
    )
    assert created.status_code == 201

    # Patient A can read own record
    pat_a_own = await client.get(
        f"/api/records/patients/{pat_a['id']}",
        headers={"Authorization": f"Bearer {pat_a_token}"},
    )
    assert pat_a_own.status_code == 200
    assert len(pat_a_own.json()) == 1

    # Patient B CANNOT read Patient A's record (IDOR blocked)
    pat_b_idor = await client.get(
        f"/api/records/patients/{pat_a['id']}",
        headers={"Authorization": f"Bearer {pat_b_token}"},
    )
    assert pat_b_idor.status_code == 403

    # Unassigned Doctor 2 CANNOT read Patient A's record
    doc2_idor = await client.get(
        f"/api/records/patients/{pat_a['id']}",
        headers={"Authorization": f"Bearer {doc2_token}"},
    )
    assert doc2_idor.status_code == 403

    # Volunteer CANNOT read Patient A's record
    vol_blocked = await client.get(
        f"/api/records/patients/{pat_a['id']}",
        headers={"Authorization": f"Bearer {vol_token}"},
    )
    assert vol_blocked.status_code == 403


async def test_failed_login_account_lockout(
    client: AsyncClient, test_mailer: EmailService
) -> None:
    """Repeated failed login attempts trigger temporary account lockout (HTTP 429)."""
    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="lockout@example.com",
        full_name="Lockout User",
    )

    for _ in range(5):
        resp = await client.post(
            "/api/auth/login",
            json={"email": "lockout@example.com", "password": "WrongPassword!9"},
        )
        assert resp.status_code == 401

    locked = await client.post(
        "/api/auth/login",
        json={"email": "lockout@example.com", "password": STRONG_PASS},
    )
    assert locked.status_code == 429


async def test_expired_lockout_allows_admin_login_and_resets_counter(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Expired lockout permits ADMIN login with correct password and resets counters."""
    from datetime import UTC, datetime, timedelta

    from sqlalchemy import select

    from app.core.security import hash_password
    from app.models.user import AccountStatus, User, UserRole

    admin = User(
        email="admin.lock@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Locked Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        failed_login_attempts=5,
        locked_until=datetime.now(UTC) - timedelta(minutes=1),
    )
    db_session.add(admin)
    await db_session.commit()

    resp = await client.post(
        "/api/auth/login",
        json={
            "email": "  Admin.Lock@Example.com  ",
            "password": STRONG_PASS,
            "remember_me": False,
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["user"]["role"] == "ADMIN"
    assert data["user"]["dashboard_path"] == "/dashboard/admin"
    assert data["access_token"]
    assert "schcms_refresh" in resp.cookies
    assert "schcms_csrf" in resp.cookies

    refreshed = (
        await db_session.execute(select(User).where(User.id == admin.id))
    ).scalar_one()
    await db_session.refresh(refreshed)
    assert refreshed.failed_login_attempts == 0
    assert refreshed.locked_until is None
