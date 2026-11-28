"""Step 13 tests for QR Digital Camp Passes, Check-In Validation, Concurrency, and Queue."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.auth import AuthAuditLog
from app.models.operations import (
    CampCheckinEvent,
    CampDigitalPass,
    CampPassStatus,
)
from app.models.user import AccountStatus, User, UserRole
from app.services.checkin_service import hash_qr_token
from app.services.email_service import EmailService

STRONG_PASS = "QrCheckin#2026"


async def _seed_admin(db: AsyncSession, email: str = "adm.qr@schcms-demo.org") -> User:
    admin = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name="QR Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(admin)
    await db.commit()
    return admin


async def _register_verify(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> dict:
    resp = await client.post(
        "/api/auth/register",
        json={
            "role": role,
            "full_name": full_name,
            "email": email,
            "phone": "+15550188888",
            "password": STRONG_PASS,
            "confirm_password": STRONG_PASS,
            "privacy_consent": True,
            **(extra or {}),
        },
    )
    assert resp.status_code == 201, resp.text
    tok = mailer.outbox[-1].token_preview
    assert tok
    ver = await client.post("/api/auth/verify-email", json={"token": tok})
    assert ver.status_code == 200
    return resp.json()


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def _setup_approved_organizer(
    client: AsyncClient,
    mailer: EmailService,
    admin_tok: str,
    *,
    email: str,
    name: str,
    org_name: str,
) -> tuple[str, str]:
    reg = await _register_verify(
        client,
        mailer,
        role="ORGANIZER",
        email=email,
        full_name=name,
        extra={"organization_name": org_name},
    )
    uid = reg["user"]["id"]
    dec = await client.patch(
        f"/api/admin/organizers/{uid}/approve",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"decision": "APPROVED", "notes": "Approved org"},
    )
    assert dec.status_code == 200
    return uid, await _login(client, email)


async def _setup_camp_fixture(
    client: AsyncClient, db_session: AsyncSession, mailer: EmailService
) -> dict:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.qr@schcms-demo.org")
    _, org_tok = await _setup_approved_organizer(
        client,
        mailer,
        adm_tok,
        email="org.qr@example.com",
        name="Org QR",
        org_name="QR Care Org",
    )
    _, other_org_tok = await _setup_approved_organizer(
        client,
        mailer,
        adm_tok,
        email="org2.qr@example.com",
        name="Other Org QR",
        org_name="Other Org",
    )

    vol1 = await _register_verify(
        client,
        mailer,
        role="VOLUNTEER",
        email="vol1.qr@example.com",
        full_name="Assigned Vol 1",
        extra={"experience_summary": "Entry desk ops", "availability": "Weekends"},
    )
    vol2 = await _register_verify(
        client,
        mailer,
        role="VOLUNTEER",
        email="vol2.qr@example.com",
        full_name="Assigned Vol 2",
        extra={"experience_summary": "Triage desk ops", "availability": "Weekends"},
    )
    await _register_verify(
        client,
        mailer,
        role="VOLUNTEER",
        email="vol.unassigned@example.com",
        full_name="Unassigned Vol",
        extra={"experience_summary": "General", "availability": "Weekends"},
    )
    doc = await _register_verify(
        client,
        mailer,
        role="DOCTOR",
        email="doc.qr@example.com",
        full_name="Dr. QR",
        extra={
            "license_number": "LIC-QR-01",
            "qualifications": "MBBS",
            "specialization": "General Medicine",
        },
    )
    await _register_verify(
        client, mailer, role="PATIENT", email="pat1.qr@example.com", full_name="Alice Patient"
    )
    await _register_verify(
        client, mailer, role="PATIENT", email="pat2.qr@example.com", full_name="Bob Patient"
    )

    loc_id = (
        await client.post(
            "/api/camps/locations",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={
                "name": "QR Civic Pavilion",
                "address_line": "500 Scan Blvd",
                "city": "Metropolis",
            },
        )
    ).json()["id"]

    start_dt = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    end_dt = (datetime.now(UTC) + timedelta(days=1, hours=6)).isoformat()

    camp_a_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={
                "title": "Camp Alpha Screening",
                "description": "Community screening with QR digital passes.",
                "location_id": loc_id,
                "start_datetime": start_dt,
                "end_datetime": end_dt,
                "max_capacity": 50,
                "initial_state": "REGISTRATION_OPEN",
            },
        )
    ).json()["id"]
    camp_b_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={
                "title": "Camp Beta Diagnostics",
                "description": "Organizer owned diagnostics camp.",
                "location_id": loc_id,
                "start_datetime": (datetime.now(UTC) + timedelta(days=2)).isoformat(),
                "end_datetime": (datetime.now(UTC) + timedelta(days=2, hours=5)).isoformat(),
                "max_capacity": 50,
                "initial_state": "DRAFT",
            },
        )
    ).json()["id"]
    await client.post(
        f"/api/camps/{camp_b_id}/submit",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_b_id}/approve",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_b_id}/open-registration",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )

    for vid in (vol1["user"]["id"], vol2["user"]["id"]):
        await client.post(
            f"/api/camps/{camp_b_id}/volunteers",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={"user_id": vid, "station_label": "QR Gate"},
        )

    return {
        "adm_tok": adm_tok,
        "org_tok": org_tok,
        "other_org_tok": other_org_tok,
        "vol1_tok": await _login(client, "vol1.qr@example.com"),
        "vol2_tok": await _login(client, "vol2.qr@example.com"),
        "unassigned_vol_tok": await _login(client, "vol.unassigned@example.com"),
        "doc_tok": await _login(client, "doc.qr@example.com"),
        "pat1_tok": await _login(client, "pat1.qr@example.com"),
        "pat2_tok": await _login(client, "pat2.qr@example.com"),
        "camp_a_id": camp_a_id,
        "camp_b_id": camp_b_id,
        "doc_id": doc["user"]["id"],
    }


async def test_qr_pass_generation_security_revocation_expiration_and_idor(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    fx = await _setup_camp_fixture(client, db_session, test_mailer)
    pat1_hdr = {"Authorization": f"Bearer {fx['pat1_tok']}"}
    pat2_hdr = {"Authorization": f"Bearer {fx['pat2_tok']}"}
    vol1_hdr = {"Authorization": f"Bearer {fx['vol1_tok']}"}

    reg_r = await client.post(
        f"/api/patient/camps/{fx['camp_b_id']}/register",
        headers=pat1_hdr,
        json={"notes": "Morning arrival"},
    )
    assert reg_r.status_code == 201, reg_r.text
    reg_id = reg_r.json()["id"]

    # Retrieve auto-issued pass + call POST without regenerate -> no duplicate active pass
    pass1 = await client.get(f"/api/patient/registrations/{reg_id}/pass", headers=pat1_hdr)
    assert pass1.status_code == 200, pass1.text
    p1_data = pass1.json()
    qr1 = p1_data["qr_payload"]
    assert qr1 and qr1.startswith("SCHCMS-PASS:v1:")
    assert "pat1.qr@example.com" not in qr1
    assert "Alice" not in qr1

    pass_no_dup = await client.post(
        f"/api/patient/registrations/{reg_id}/pass",
        headers=pat1_hdr,
        json={"regenerate": False},
    )
    assert pass_no_dup.status_code == 200
    assert pass_no_dup.json()["pass_id"] == p1_data["pass_id"]

    # DB stores SHA-256 hash, never plaintext token hash equality
    db_pass = (
        await db_session.execute(
            select(CampDigitalPass).where(CampDigitalPass.id == UUID(p1_data["pass_id"]))
        )
    ).scalar_one()
    assert db_pass.token_hash == hash_qr_token(qr1)
    assert db_pass.encrypted_qr_payload != qr1

    # Patient 2 IDOR blocked on Patient 1's pass
    idor_r = await client.get(f"/api/patient/registrations/{reg_id}/pass", headers=pat2_hdr)
    assert idor_r.status_code == 403

    # Regenerate pass -> unpredictable different token, old token revoked & rejected
    regen = await client.post(
        f"/api/patient/registrations/{reg_id}/pass",
        headers=pat1_hdr,
        json={"regenerate": True},
    )
    assert regen.status_code == 200
    qr2 = regen.json()["qr_payload"]
    assert qr2 != qr1

    replay_revoked = await client.post(
        "/api/camp-checkin/scan",
        headers=vol1_hdr,
        json={"camp_id": fx["camp_b_id"], "qr_token": qr1},
    )
    assert replay_revoked.status_code == 400
    assert "revoked" in replay_revoked.json()["detail"].lower()

    # Cross-camp mismatch rejected
    cross_camp = await client.post(
        "/api/camp-checkin/validate",
        headers={"Authorization": f"Bearer {fx['adm_tok']}"},
        json={"camp_id": fx["camp_a_id"], "qr_token": qr2},
    )
    assert cross_camp.status_code == 200
    assert cross_camp.json()["valid"] is False
    assert cross_camp.json()["code"] == "CAMP_MISMATCH"

    # Invalid token rejected
    invalid = await client.post(
        "/api/camp-checkin/scan",
        headers=vol1_hdr,
        json={"camp_id": fx["camp_b_id"], "qr_token": "SCHCMS-PASS:v1:nonexistent_token_value"},
    )
    assert invalid.status_code == 404

    # Expired token rejected
    db_pass2 = (
        await db_session.execute(
            select(CampDigitalPass).where(
                CampDigitalPass.id == UUID(regen.json()["pass_id"])
            )
        )
    ).scalar_one()
    db_pass2.expires_at = datetime.now(UTC) - timedelta(hours=1)
    await db_session.commit()

    exp_res = await client.post(
        "/api/camp-checkin/scan",
        headers=vol1_hdr,
        json={"camp_id": fx["camp_b_id"], "qr_token": qr2},
    )
    assert exp_res.status_code == 400
    assert "expired" in exp_res.json()["detail"].lower()

    # Regenerate & then cancel registration -> pass automatically revoked
    db_pass2.status = CampPassStatus.REVOKED
    await db_session.commit()
    regen2 = await client.post(
        f"/api/patient/registrations/{reg_id}/pass",
        headers=pat1_hdr,
        json={"regenerate": True},
    )
    assert regen2.status_code == 200
    qr3 = regen2.json()["qr_payload"]

    cancel_r = await client.post(
        f"/api/patient/registrations/{reg_id}/cancel", headers=pat1_hdr
    )
    assert cancel_r.status_code == 200
    cancelled_scan = await client.post(
        "/api/camp-checkin/scan",
        headers=vol1_hdr,
        json={"camp_id": fx["camp_b_id"], "qr_token": qr3},
    )
    assert cancelled_scan.status_code == 400


async def test_concurrent_checkin_manual_lookup_queue_and_correction_audit(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    fx = await _setup_camp_fixture(client, db_session, test_mailer)
    pat1_hdr = {"Authorization": f"Bearer {fx['pat1_tok']}"}
    pat2_hdr = {"Authorization": f"Bearer {fx['pat2_tok']}"}
    vol1_hdr = {"Authorization": f"Bearer {fx['vol1_tok']}"}
    vol2_hdr = {"Authorization": f"Bearer {fx['vol2_tok']}"}
    unassigned_hdr = {"Authorization": f"Bearer {fx['unassigned_vol_tok']}"}
    org_hdr = {"Authorization": f"Bearer {fx['org_tok']}"}
    other_org_hdr = {"Authorization": f"Bearer {fx['other_org_tok']}"}

    reg1 = (
        await client.post(
            f"/api/patient/camps/{fx['camp_b_id']}/register",
            headers=pat1_hdr,
            json={},
        )
    ).json()
    reg2 = (
        await client.post(
            f"/api/patient/camps/{fx['camp_b_id']}/register",
            headers=pat2_hdr,
            json={},
        )
    ).json()

    qr1 = (
        await client.get(
            f"/api/patient/registrations/{reg1['id']}/pass", headers=pat1_hdr
        )
    ).json()["qr_payload"]

    # Unauthorized roles & unassigned volunteer rejected (403)
    doc_hdr = {"Authorization": f"Bearer {fx['doc_tok']}"}
    for bad_hdr in (unassigned_hdr, other_org_hdr, pat1_hdr, doc_hdr):
        denied = await client.post(
            "/api/camp-checkin/scan",
            headers=bad_hdr,
            json={"camp_id": fx["camp_b_id"], "qr_token": qr1},
        )
        assert denied.status_code == 403

    # Concurrent double scan by two assigned volunteers -> strictly [200, 409]
    s1, s2 = await asyncio.gather(
        client.post(
            "/api/camp-checkin/scan",
            headers=vol1_hdr,
            json={"camp_id": fx["camp_b_id"], "qr_token": qr1},
        ),
        client.post(
            "/api/camp-checkin/scan",
            headers=vol2_hdr,
            json={"camp_id": fx["camp_b_id"], "qr_token": qr1},
        ),
    )
    assert sorted([s1.status_code, s2.status_code]) == [200, 409], (s1.text, s2.text)
    winner = s1 if s1.status_code == 200 else s2
    conf = winner.json()["confirmation"]
    assert conf["queue_number"] == "Q-001"
    assert conf["queue_status"] == "CHECKED_IN"
    event_id = conf["event_id"]

    # Strictly 1 check-in event persisted in DB
    events = (
        await db_session.execute(
            select(CampCheckinEvent).where(
                CampCheckinEvent.registration_id == UUID(reg1["id"])
            )
        )
    ).scalars().all()
    assert len(events) == 1

    # Patient digital pass reflects CHECKED_IN + queue_number Q-001
    p1_after = (
        await client.get(
            f"/api/patient/registrations/{reg1['id']}/pass", headers=pat1_hdr
        )
    ).json()
    assert p1_after["registration_status"] == "ATTENDED"
    assert p1_after["queue_number"] == "Q-001"
    assert p1_after["queue_status"] == "CHECKED_IN"

    # Progress queue status cleanly: CHECKED_IN -> WAITING -> IN_SERVICE -> COMPLETED
    for next_q in ("WAITING", "IN_SERVICE", "COMPLETED"):
        q_r = await client.patch(
            f"/api/camp-checkin/registrations/{reg1['id']}/queue",
            headers=vol1_hdr,
            json={"queue_status": next_q},
        )
        assert q_r.status_code == 200
        assert q_r.json()["queue_status"] == next_q

    # Manual lookup authorized for assigned vol, forbidden for unassigned
    assert (
        await client.post(
            "/api/camp-checkin/manual-lookup",
            headers=unassigned_hdr,
            json={
                "camp_id": fx["camp_b_id"],
                "registration_code": reg2["registration_code"],
            },
        )
    ).status_code == 403

    ml = await client.post(
        "/api/camp-checkin/manual-lookup",
        headers=vol1_hdr,
        json={
            "camp_id": fx["camp_b_id"],
            "registration_code": reg2["registration_code"],
        },
    )
    assert ml.status_code == 200
    assert ml.json()["eligible_for_checkin"] is True

    mc = await client.post(
        "/api/camp-checkin/manual-checkin",
        headers=vol1_hdr,
        json={"camp_id": fx["camp_b_id"], "registration_id": reg2["id"]},
    )
    assert mc.status_code == 200
    assert mc.json()["confirmation"]["queue_number"] == "Q-002"

    # Overview counts & staff activity accurate
    ov = (
        await client.get(
            f"/api/camp-checkin/camps/{fx['camp_b_id']}/overview",
            headers=org_hdr,
        )
    ).json()
    assert ov["total_registered"] == 2
    assert ov["checked_in_count"] == 2
    assert ov["completed_queue_count"] == 1
    assert ov["checkin_progress_percent"] == 100.0
    assert len(ov["staff_activity"]) >= 1

    # Attendance correction blocked for volunteer, allowed with audit for organizer
    vol_corr = await client.post(
        f"/api/camp-checkin/records/{event_id}/correct",
        headers=vol1_hdr,
        json={"reason": "Attempted override"},
    )
    assert vol_corr.status_code == 403

    org_corr = await client.post(
        f"/api/camp-checkin/records/{event_id}/correct",
        headers=org_hdr,
        json={"reason": "Duplicate family entry scanned by mistake"},
    )
    assert org_corr.status_code == 200
    assert org_corr.json()["registration_status"] == "REGISTERED"
    assert org_corr.json()["queue_status"] == "REGISTERED"

    # Audit trails recorded cleanly
    audits = (
        await client.get(
            f"/api/camp-checkin/camps/{fx['camp_b_id']}/audits",
            headers=org_hdr,
        )
    ).json()
    actions = {a["action"] for a in audits}
    assert {"PASS_ISSUED", "CHECKED_IN", "QUEUE_UPDATED", "ATTENDANCE_CORRECTED"} <= actions

    sec_audits = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.outcome == "DENIED")
        )
    ).scalars().all()
    assert len(sec_audits) >= 5
