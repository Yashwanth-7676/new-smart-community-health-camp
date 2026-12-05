"""Step 20 security, privacy, RBAC, upload, CSP, and N+1 performance audit tests."""

from datetime import UTC, datetime, timedelta

import jwt
from httpx import AsyncClient
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import hash_password
from app.models.operations import CampLocation, CampStatus, HealthCamp
from app.models.user import AccountStatus, ApprovalStatus, OrganizerProfile, User, UserRole
from app.services.email_service import EmailService

DEFAULT_PASS = "SecUser#2026"


async def _register_and_verify(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> None:
    payload: dict = {
        "email": email,
        "password": DEFAULT_PASS,
        "confirm_password": DEFAULT_PASS,
        "phone": "+15550108888",
        "privacy_consent": True,
        "full_name": full_name,
        "role": role,
    }
    if extra:
        payload.update(extra)
    reg = await client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    verify_tok = mailer.outbox[-1].token_preview
    assert verify_tok
    ver = await client.post("/api/auth/verify-email", json={"token": verify_tok})
    assert ver.status_code == 200, ver.text


async def _login(client: AsyncClient, email: str, password: str = DEFAULT_PASS) -> str:
    res = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def test_security_audit_production_settings_validation() -> None:
    """Reject insecure default secrets and unsecure cookies in production."""
    import pytest

    with pytest.raises(ValueError, match="SCHCMS_JWT_SECRET_KEY"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret_key="dev-only-replace-with-random-64-char-secret",
            field_encryption_key="x" * 44,
            cookie_secure=True,
        )

    with pytest.raises(ValueError, match="SCHCMS_FIELD_ENCRYPTION_KEY"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
            field_encryption_key="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            cookie_secure=True,
        )

    with pytest.raises(ValueError, match="SCHCMS_COOKIE_SECURE"):
        Settings(
            _env_file=None,
            app_env="production",
            jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
            field_encryption_key="B" * 43 + "=",
            cookie_secure=False,
        )

    ok = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
    )
    assert ok.cookie_secure is True


async def test_jwt_confusion_password_reset_and_suspension_revoke_access_tokens(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Confirm instant access-token revocation on password reset and suspension."""
    admin = User(
        email="sec.admin@example.com",
        password_hash=hash_password("SecAdmin#2026"),
        full_name="Security Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(admin)
    await db_session.commit()

    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="sec.patient@example.com",
        full_name="Security Patient",
    )
    token1 = await _login(client, "sec.patient@example.com")
    hdr1 = {"Authorization": f"Bearer {token1}"}
    assert (await client.get("/api/auth/me", headers=hdr1)).status_code == 200

    # Alg=none forged JWT must be rejected
    alg_none = jwt.encode(
        {
            "sub": str(admin.id),
            "role": "ADMIN",
            "status": "ACTIVE",
            "typ": "access",
            "ver": 1,
            "exp": int((datetime.now(UTC) + timedelta(minutes=10)).timestamp()),
        },
        "",
        algorithm="none",
    )
    assert (
        await client.get("/api/auth/me", headers={"Authorization": f"Bearer {alg_none}"})
    ).status_code == 401

    # Password reset immediately invalidates prior access JWT via token_version
    await client.post("/api/auth/forgot-password", json={"email": "sec.patient@example.com"})
    reset_tok = test_mailer.outbox[-1].token_preview
    assert reset_tok
    rst = await client.post(
        "/api/auth/reset-password",
        json={
            "token": reset_tok,
            "new_password": "NewSecPass#2026",
            "confirm_password": "NewSecPass#2026",
        },
    )
    assert rst.status_code == 200
    assert (await client.get("/api/auth/me", headers=hdr1)).status_code == 401

    # Login with new password succeeds; admin suspension revokes token2 immediately
    token2 = await _login(client, "sec.patient@example.com", "NewSecPass#2026")
    hdr2 = {"Authorization": f"Bearer {token2}"}
    me2 = await client.get("/api/auth/me", headers=hdr2)
    assert me2.status_code == 200
    pat_id = me2.json()["id"]

    admin_tok = await _login(client, "sec.admin@example.com", "SecAdmin#2026")
    adm_hdr = {"Authorization": f"Bearer {admin_tok}"}
    susp = await client.patch(
        f"/api/admin/users/{pat_id}/status",
        headers=adm_hdr,
        json={"account_status": "SUSPENDED"},
    )
    assert susp.status_code == 200
    assert (await client.get("/api/auth/me", headers=hdr2)).status_code == 401


async def test_cors_csrf_preflight_security_headers_and_csv_formula_escape(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Verify CORS X-CSRF-Token preflight, security headers, and CSV injection escaping."""
    pre = await client.options(
        "/api/auth/refresh",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-CSRF-Token,Content-Type",
        },
    )
    assert pre.status_code == 200
    allow_hdrs = pre.headers.get("access-control-allow-headers", "").lower()
    assert "x-csrf-token" in allow_hdrs

    health_res = await client.get("/api/health")
    assert health_res.headers.get("x-content-type-options") == "nosniff"
    assert health_res.headers.get("x-frame-options") == "DENY"
    assert health_res.headers.get("cache-control") == "no-store"
    assert health_res.headers.get("permissions-policy")

    # Seed approved organizer, camp, and malicious formula-named patient registration
    org_user = User(
        email="csv.org@example.com",
        password_hash=hash_password("SecOrg#2026"),
        full_name="CSV Safe Org",
        role=UserRole.ORGANIZER,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(org_user)
    await db_session.flush()
    db_session.add(
        OrganizerProfile(
            user_id=org_user.id,
            organization_name="Safe Health NGO",
            approval_status=ApprovalStatus.APPROVED,
        )
    )
    loc = CampLocation(
        name="Audit Venue",
        address_line="10 Safety Ave",
        city="CleanCity",
        max_stations=4,
    )
    db_session.add(loc)
    await db_session.flush()
    now = datetime.now(UTC)
    camp = HealthCamp(
        organizer_id=org_user.id,
        location_id=loc.id,
        title="Formula Defense Camp",
        description="CSV safety verification camp.",
        specialties=["General"],
        start_datetime=now + timedelta(days=2),
        end_datetime=now + timedelta(days=2, hours=4),
        max_capacity=20,
        status=CampStatus.UPCOMING,
    )
    db_session.add(camp)
    await db_session.commit()

    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="formula.pat@example.com",
        full_name="=CMD('calc')",
    )
    pat_tok = await _login(client, "formula.pat@example.com")
    reg_res = await client.post(
        f"/api/patient/camps/{camp.id}/register",
        headers={"Authorization": f"Bearer {pat_tok}"},
    )
    assert reg_res.status_code == 201

    org_tok = await _login(client, "csv.org@example.com", "SecOrg#2026")
    csv_dl = await client.get(
        f"/api/organizer/camps/{camp.id}/registrations/export",
        headers={"Authorization": f"Bearer {org_tok}"},
    )
    assert csv_dl.status_code == 200
    assert "\"'=CMD('calc')\"" in csv_dl.text


async def test_oversized_upload_rejected_bounded_and_n_plus_one_eliminated(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Confirm bounded upload size rejection (413) and O(1) query count on admin camps."""
    from app.main import app

    admin = User(
        email="perf.admin@example.com",
        password_hash=hash_password("PerfAdmin#2026"),
        full_name="Perf Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(admin)
    loc = CampLocation(
        name="Perf Hub",
        address_line="99 Latency Rd",
        city="FastCity",
        max_stations=5,
    )
    db_session.add(loc)
    await db_session.flush()
    now = datetime.now(UTC)
    for i in range(8):
        db_session.add(
            HealthCamp(
                location_id=loc.id,
                title=f"Scale Camp {i}",
                description="Batch serialization test.",
                specialties=["General"],
                start_datetime=now + timedelta(days=i + 1),
                end_datetime=now + timedelta(days=i + 1, hours=3),
                max_capacity=50,
                status=CampStatus.UPCOMING,
            )
        )
    await db_session.commit()

    adm_tok = await _login(client, "perf.admin@example.com", "PerfAdmin#2026")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    query_count = 0
    sync_engine = db_session.get_bind()

    def _count_queries(*_args, **_kwargs) -> None:
        nonlocal query_count
        query_count += 1

    event.listen(sync_engine, "before_cursor_execute", _count_queries)
    try:
        res_small = await client.get("/api/admin/camps?page=1&page_size=2", headers=adm_hdr)
        q_small = query_count
        query_count = 0
        res = await client.get("/api/admin/camps?page=1&page_size=20", headers=adm_hdr)
        q_large = query_count
    finally:
        event.remove(sync_engine, "before_cursor_execute", _count_queries)

    assert res_small.status_code == 200
    assert res.status_code == 200
    assert len(res.json()["items"]) == 8
    # Expect constant O(1) query count regardless of N (<= 12; previously 5 + 1 + 1 + 5*N)
    assert q_small <= 12
    assert q_large == q_small, f"N+1 scaling detected: 2 camps={q_small}, 8 camps={q_large}"

    # Verify bounded upload rejection (413) with patched small limit
    await _register_and_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="upload.doc@example.com",
        full_name="Dr. Upload Guard",
        extra={
            "license_number": "UP-GUARD-1",
            "qualifications": "MBBS",
            "specialization": "General",
        },
    )
    await _register_and_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="upload.pat@example.com",
        full_name="Upload Patient",
    )
    pat_tok = await _login(client, "upload.pat@example.com")
    pat_me = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {pat_tok}"})
    pat_id = pat_me.json()["id"]
    docs_pending = (await client.get("/api/admin/doctors/pending", headers=adm_hdr)).json()
    doc_uid = next(d["user_id"] for d in docs_pending if d["email"] == "upload.doc@example.com")
    await client.patch(
        f"/api/admin/doctors/{doc_uid}/verify",
        headers=adm_hdr,
        json={"decision": "APPROVED"},
    )
    doc_tok = await _login(client, "upload.doc@example.com")
    orig_get_settings = app.dependency_overrides.get(get_settings)
    base_cfg = orig_get_settings() if orig_get_settings else get_settings()
    small_cfg = base_cfg.model_copy(update={"clinical_max_document_bytes": 64})
    app.dependency_overrides[get_settings] = lambda: small_cfg
    try:
        up_res = await client.post(
            "/api/doctor/documents",
            headers={"Authorization": f"Bearer {doc_tok}"},
            data={"patient_user_id": pat_id, "title": "Too Big", "category": "OTHER"},
            files={"file": ("big.pdf", b"%PDF-" + (b"0" * 200), "application/pdf")},
        )
        assert up_res.status_code == 413
    finally:
        if orig_get_settings is not None:
            app.dependency_overrides[get_settings] = orig_get_settings
        else:
            app.dependency_overrides.pop(get_settings, None)
