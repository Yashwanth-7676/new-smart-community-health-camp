"""Step 16 tests: structured prescriptions, lifecycle, versioning, validation, safety & RBAC."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import (
    AccountStatus,
    AuthAuditLog,
    Notification,
    Prescription,
    PrescriptionStatus,
    User,
    UserRole,
)
from app.services.email_service import EmailService


async def _register_verify_login(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> tuple[str, dict]:
    payload: dict = {
        "email": email,
        "password": "RxSafetyUser!234",
        "confirm_password": "RxSafetyUser!234",
        "phone": "+15550188888",
        "privacy_consent": True,
        "full_name": full_name,
        "role": role,
    }
    if extra:
        payload.update(extra)
    reg = await client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    token = mailer.outbox[-1].token_preview
    assert token
    ver = await client.post("/api/auth/verify-email", json={"token": token})
    assert ver.status_code == 200, ver.text
    login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": "RxSafetyUser!234"},
    )
    assert login.status_code == 200, login.text
    data = login.json()
    return data["access_token"], data["user"]


async def _seed_admin(db: AsyncSession, email: str = "adm.rx16@example.com") -> User:
    admin = User(
        email=email,
        password_hash=hash_password("RxSafetyAdmin!234"),
        full_name="Rx Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(admin)
    await db.commit()
    await db.refresh(admin)
    return admin


async def _login(client: AsyncClient, email: str, password: str) -> str:
    res = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


@pytest.mark.asyncio
async def test_advanced_prescription_lifecycle_validation_versioning_and_security(
    client: AsyncClient,
    db_session: AsyncSession,
    test_mailer: EmailService,
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.rx16@example.com", "RxSafetyAdmin!234")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    doc_a_tok, doc_a = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.alpha16@example.com",
        full_name="Dr. Alpha Rx",
        extra={
            "license_number": "MD-RX-1601",
            "qualifications": "MD General Medicine",
            "specialization": "Internal Medicine",
        },
    )
    doc_b_tok, doc_b = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.beta16@example.com",
        full_name="Dr. Beta Rx",
        extra={
            "license_number": "MD-RX-1602",
            "qualifications": "MD Pediatrics",
            "specialization": "Pediatrics",
        },
    )
    _, unverified_doc = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.unver16@example.com",
        full_name="Dr. Unverified Rx",
        extra={
            "license_number": "MD-RX-9999",
            "qualifications": "MBBS",
            "specialization": "General",
        },
    )
    del unverified_doc
    unver_tok = await _login(client, "doc.unver16@example.com", "RxSafetyUser!234")

    org_tok, org = await _register_verify_login(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org16@example.com",
        full_name="Organizer Rx",
        extra={"organization_name": "City Clinic Trust"},
    )
    vol_tok, _ = await _register_verify_login(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol16@example.com",
        full_name="Volunteer Rx",
        extra={"experience_summary": "Desk intake", "availability": "Daily"},
    )
    pat_1_tok, pat_1 = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.one16@example.com",
        full_name="Patient One Rx",
    )
    pat_2_tok, _ = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.two16@example.com",
        full_name="Patient Two Rx",
    )

    for did in (doc_a["id"], doc_b["id"]):
        assert (
            await client.patch(
                f"/api/admin/doctors/{did}/verify",
                headers=adm_hdr,
                json={"decision": "APPROVED"},
            )
        ).status_code == 200
    assert (
        await client.patch(
            f"/api/admin/organizers/{org['id']}/approve",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
    ).status_code == 200

    doc_a_tok = await _login(client, "doc.alpha16@example.com", "RxSafetyUser!234")
    doc_b_tok = await _login(client, "doc.beta16@example.com", "RxSafetyUser!234")

    doc_a_hdr = {"Authorization": f"Bearer {doc_a_tok}"}
    doc_b_hdr = {"Authorization": f"Bearer {doc_b_tok}"}
    pat_1_hdr = {"Authorization": f"Bearer {pat_1_tok}"}
    pat_2_hdr = {"Authorization": f"Bearer {pat_2_tok}"}
    unver_hdr = {"Authorization": f"Bearer {unver_tok}"}
    org_hdr = {"Authorization": f"Bearer {org_tok}"}
    vol_hdr = {"Authorization": f"Bearer {vol_tok}"}

    loc = (
        await client.post(
            "/api/admin/locations",
            headers=adm_hdr,
            json={
                "name": "East Rx Venue",
                "address_line": "10 Rx Plaza",
                "city": "Austin",
                "max_stations": 3,
            },
        )
    ).json()
    start1 = (datetime.now(UTC) + timedelta(days=1)).replace(
        hour=9, minute=0, second=0, microsecond=0
    )
    camp1 = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Alpha Rx Camp 16",
                "description": "Outpatient clinic",
                "location_id": loc["id"],
                "specialties": ["Internal Medicine"],
                "start_datetime": start1.isoformat(),
                "end_datetime": (start1 + timedelta(hours=5)).isoformat(),
                "max_capacity": 20,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_a["id"]],
            },
        )
    ).json()

    assert (
        await client.post(
            f"/api/patient/camps/{camp1['id']}/register",
            headers=pat_1_hdr,
            json={},
        )
    ).status_code == 201

    consult = (
        await client.post(
            "/api/doctor/consultations",
            headers=doc_a_hdr,
            json={
                "patient_user_id": pat_1["id"],
                "camp_id": camp1["id"],
                "chief_complaint": "Elevated blood glucose & BP",
                "status": "IN_PROGRESS",
            },
        )
    ).json()

    # 1. Unverified doctor & unauthorized roles blocked
    sample_payload = {
        "patient_user_id": pat_1["id"],
        "consultation_id": consult["id"],
        "items": [
            {
                "medication_name": "Metformin",
                "dosage": "500 mg",
                "frequency": "Once daily",
                "duration_days": 30,
            }
        ],
    }
    for bad_hdr in (unver_hdr, pat_1_hdr, org_hdr, vol_hdr, adm_hdr):
        assert (
            await client.post("/api/doctor/prescriptions", headers=bad_hdr, json=sample_payload)
        ).status_code == 403

    # Doc B has NO care relationship with Patient 1 -> 403 IDOR
    assert (
        await client.post("/api/doctor/prescriptions", headers=doc_b_hdr, json=sample_payload)
    ).status_code == 403

    # 2. Invalid dosage/duration validation rejected cleanly (422)
    invalid_dose = {
        "patient_user_id": pat_1["id"],
        "items": [
            {
                "medication_name": "Metformin",
                "dose_amount": "-500",
                "dosage": "500 mg",
                "frequency": "Once daily",
                "duration_days": 30,
            }
        ],
    }
    assert (
        await client.post("/api/doctor/prescriptions", headers=doc_a_hdr, json=invalid_dose)
    ).status_code == 422

    blank_freq = {
        "patient_user_id": pat_1["id"],
        "items": [
            {
                "medication_name": "Metformin",
                "dosage": "500 mg",
                "frequency": "   ",
                "duration_days": 0,
            }
        ],
    }
    assert (
        await client.post("/api/doctor/prescriptions", headers=doc_a_hdr, json=blank_freq)
    ).status_code == 422

    # 3. Create structured DRAFT prescription with multiple medications + clinician-only notes
    secret_clinician_note = "PRIVATE_CLINICIAN_NOTE_9812_DO_NOT_LEAK"
    draft_res = await client.post(
        "/api/doctor/prescriptions",
        headers=doc_a_hdr,
        json={
            "patient_user_id": pat_1["id"],
            "consultation_id": consult["id"],
            "save_as_draft": True,
            "expires_days": 30,
            "clinician_notes": secret_clinician_note,
            "general_instructions": "Take morning dose after breakfast.",
            "items": [
                {
                    "medication_name": "Metformin",
                    "strength": "500 mg",
                    "formulation": "Tablet",
                    "dose_amount": "500",
                    "dose_unit": "mg",
                    "dosage": "1 tablet (500 mg)",
                    "frequency": "Once daily",
                    "duration_days": 30,
                    "quantity": "30 tablets",
                    "route": "Oral",
                    "instructions": "Take with food",
                },
                {
                    "medication_name": "Amlodipine",
                    "dosage": "5 mg",
                    "frequency": "Once daily",
                    "duration_days": 30,
                    "route": "Oral",
                },
            ],
        },
    )
    assert draft_res.status_code == 201, draft_res.text
    rx = draft_res.json()
    rx_id = rx["id"]
    assert rx["status"] == "DRAFT"
    assert len(rx["items"]) == 2
    assert rx["clinician_notes"] == secret_clinician_note
    # Item 2 omitted strength/quantity/instructions -> flagged explicitly without fabricating
    assert any("Amlodipine" in w and "strength" in w for w in rx["incomplete_warnings"])

    # Verify DB encrypts clinician_notes_encrypted
    raw_rx = (
        await db_session.execute(select(Prescription).where(Prescription.id == UUID(rx_id)))
    ).scalar_one()
    assert raw_rx.clinician_notes_encrypted is not None
    assert secret_clinician_note.encode() not in raw_rx.clinician_notes_encrypted

    # Patient must NOT see DRAFT prescriptions anywhere
    assert (await client.get("/api/patient/prescriptions", headers=pat_1_hdr)).json() == []
    assert (
        await client.get(f"/api/patient/prescriptions/{rx_id}", headers=pat_1_hdr)
    ).status_code == 403

    # 4. Edit DRAFT, then issue cleanly -> status ISSUED, v1 created, non-sensitive notification
    edit_draft = await client.patch(
        f"/api/doctor/prescriptions/{rx_id}/draft",
        headers=doc_a_hdr,
        json={
            "items": [
                {
                    "medication_name": "Metformin ER",
                    "strength": "500 mg",
                    "formulation": "Extended-release tablet",
                    "dosage": "1 tablet",
                    "frequency": "Once daily",
                    "duration_days": 30,
                    "quantity": "30 tablets",
                    "route": "Oral",
                    "instructions": "Swallow whole with evening meal",
                },
                {
                    "medication_name": "Amlodipine",
                    "strength": "5 mg",
                    "formulation": "Tablet",
                    "dosage": "5 mg",
                    "frequency": "Every morning",
                    "duration_days": 30,
                    "quantity": "30 tablets",
                    "route": "Oral",
                    "instructions": "Monitor sitting blood pressure",
                },
            ]
        },
    )
    assert edit_draft.status_code == 200
    assert edit_draft.json()["incomplete_warnings"] == []

    issued_res = await client.post(
        f"/api/doctor/prescriptions/{rx_id}/issue", headers=doc_a_hdr
    )
    assert issued_res.status_code == 200
    assert issued_res.json()["status"] == "ISSUED"
    assert issued_res.json()["version_number"] == 1

    # Confirm notification preview NEVER exposes specific drug names
    notifs = (
        await db_session.execute(
            select(Notification).where(Notification.user_id == UUID(pat_1["id"]))
        )
    ).scalars().all()
    assert any(rx["prescription_code"] in n.body for n in notifs)
    assert all("Metformin" not in n.body and "Amlodipine" not in n.body for n in notifs)

    # 5. Issued prescription CANNOT be silently overwritten via /draft
    overwrite_attempt = await client.patch(
        f"/api/doctor/prescriptions/{rx_id}/draft",
        headers=doc_a_hdr,
        json={"general_instructions": "Silent edit"},
    )
    assert overwrite_attempt.status_code == 400

    # Patient reads issued prescription WITHOUT private clinician notes exposed
    pat_list = (await client.get("/api/patient/prescriptions", headers=pat_1_hdr)).json()
    assert len(pat_list) == 1
    assert "clinician_notes" not in pat_list[0]
    assert pat_list[0]["status"] == "ISSUED"

    # Cross-patient & non-clinical roles strictly denied downloads
    assert (
        await client.get(f"/api/patient/prescriptions/{rx_id}/download", headers=pat_2_hdr)
    ).status_code == 403
    for bad_hdr in (vol_hdr, org_hdr, adm_hdr, doc_b_hdr):
        assert (
            await client.get(f"/api/doctor/prescriptions/{rx_id}/download", headers=bad_hdr)
        ).status_code == 403

    # 6. Controlled amendment preserves v1 and creates v2
    amend_res = await client.post(
        f"/api/doctor/prescriptions/{rx_id}/amend",
        headers=doc_a_hdr,
        json={
            "amendment_reason": "Adjusted Amlodipine timing to evening dose",
            "items": [
                {
                    "medication_name": "Metformin ER",
                    "strength": "500 mg",
                    "dosage": "1 tablet",
                    "frequency": "Once daily",
                    "duration_days": 30,
                    "quantity": "30 tablets",
                    "route": "Oral",
                    "instructions": "With evening meal",
                },
                {
                    "medication_name": "Amlodipine",
                    "strength": "5 mg",
                    "dosage": "5 mg",
                    "frequency": "Every evening",
                    "duration_days": 30,
                    "quantity": "30 tablets",
                    "route": "Oral",
                    "instructions": "Take before sleep",
                },
            ],
        },
    )
    assert amend_res.status_code == 200
    assert amend_res.json()["status"] == "AMENDED"
    assert amend_res.json()["version_number"] == 2

    # Non-author Doc B cannot amend
    assert (
        await client.post(
            f"/api/doctor/prescriptions/{rx_id}/amend",
            headers=doc_b_hdr,
            json={
                "amendment_reason": "Tamper",
                "items": [
                    {
                        "medication_name": "Placebo",
                        "dosage": "1 mg",
                        "frequency": "Daily",
                        "duration_days": 1,
                    }
                ],
            },
        )
    ).status_code == 403

    # 7. Cancel prescription with mandatory reason -> CANCELLED, v3 preserved
    cancel_res = await client.post(
        f"/api/doctor/prescriptions/{rx_id}/cancel",
        headers=doc_a_hdr,
        json={"cancellation_reason": "Patient reported mild ankle swelling; order discontinued."},
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "CANCELLED"
    assert (
        cancel_res.json()["cancellation_reason"]
        == "Patient reported mild ankle swelling; order discontinued."
    )

    # Cannot amend or re-cancel cancelled prescription
    assert (
        await client.post(
            f"/api/doctor/prescriptions/{rx_id}/cancel",
            headers=doc_a_hdr,
            json={"cancellation_reason": "Duplicate"},
        )
    ).status_code == 400

    # 8. Patient & doctor retrieve full immutable versions v1, v2, v3
    versions_res = await client.get(
        f"/api/patient/prescriptions/{rx_id}/versions", headers=pat_1_hdr
    )
    assert versions_res.status_code == 200
    versions = versions_res.json()
    assert [v["version_number"] for v in versions] == [3, 2, 1]
    assert versions[2]["items"][1]["frequency"] == "Every morning"
    assert versions[1]["items"][1]["frequency"] == "Every evening"
    assert versions[0]["status"] == "CANCELLED"

    # 9. Clean printable HTML A4 document omits secrets & clinician notes
    html_dl = await client.get(
        f"/api/patient/prescriptions/{rx_id}/download?format=html",
        headers=pat_1_hdr,
    )
    assert html_dl.status_code == 200
    assert "text/html" in html_dl.headers["content-type"]
    assert rx["prescription_code"] in html_dl.text
    assert "CANCELLED" in html_dl.text
    assert secret_clinician_note not in html_dl.text

    # 10. Audit trail records issue, amend, cancel & download cleanly
    audits = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.resource_id == rx_id)
        )
    ).scalars().all()
    audit_actions = {a.action for a in audits}
    assert "PRESCRIPTION_DRAFT_CREATED" in audit_actions
    assert "PRESCRIPTION_ISSUED" in audit_actions
    assert "PRESCRIPTION_AMENDED" in audit_actions
    assert "PRESCRIPTION_CANCELLED" in audit_actions
    assert "PATIENT_PRESCRIPTION_DOWNLOADED" in audit_actions

    # Doctor authorized medication history endpoint works cleanly
    doc_pat_hist = await client.get(
        f"/api/doctor/patients/{pat_1['id']}/prescriptions", headers=doc_a_hdr
    )
    assert doc_pat_hist.status_code == 200
    assert len(doc_pat_hist.json()) == 1
    assert PrescriptionStatus.CANCELLED.value == doc_pat_hist.json()[0]["status"]
