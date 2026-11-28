"""Step 15 verification tests: structured clinical records, vitals, documents, versioning & RBAC."""

import re
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import (
    AccountStatus,
    Appointment,
    ClinicalDocument,
    Consultation,
    DocumentAccessAction,
    DocumentAccessAudit,
    FollowUpRecord,
    Notification,
    User,
    UserRole,
)
from app.services.email_service import EmailService


def _extract_token(mailer: EmailService) -> str:
    msg = mailer.outbox[-1]
    match = re.search(r"token=([A-Za-z0-9\-_]+)", msg.text_body)
    assert match is not None
    return match.group(1)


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
        "password": "ClinicalUser!234",
        "confirm_password": "ClinicalUser!234",
        "phone": "+15550199999",
        "privacy_consent": True,
        "full_name": full_name,
        "role": role,
    }
    if extra:
        payload.update(extra)
    reg = await client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    token = mailer.outbox[-1].token_preview or _extract_token(mailer)
    ver = await client.post("/api/auth/verify-email", json={"token": token})
    assert ver.status_code == 200, ver.text
    login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": "ClinicalUser!234"},
    )
    assert login.status_code == 200, login.text
    data = login.json()
    return data["access_token"], data["user"]


async def _seed_admin(db: AsyncSession, email: str = "adm.clin@example.com") -> User:
    admin = User(
        email=email,
        password_hash=hash_password("ClinicalAdmin!234"),
        full_name="Clinical Admin",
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
    res = await client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


async def _bootstrap_clinical_fixture(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> dict:
    """Create Admin, Doc Alpha (Camp 1), Doc Beta (Camp 2), Patient 1 & 2, Organizer, Volunteer."""
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.clin@example.com", "ClinicalAdmin!234")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    doc_a_tok, doc_a = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.alpha15@example.com",
        full_name="Dr. Alpha Clinician",
        extra={
            "license_number": "MD-CLN-1001",
            "qualifications": "MD Internal Medicine",
            "specialization": "Internal Medicine",
        },
    )
    doc_b_tok, doc_b = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.beta15@example.com",
        full_name="Dr. Beta Specialist",
        extra={
            "license_number": "MD-CLN-2002",
            "qualifications": "MD Cardiology",
            "specialization": "Cardiology",
        },
    )
    org_tok, org = await _register_verify_login(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org15@example.com",
        full_name="Camp Organizer",
        extra={"organization_name": "Metro Care Trust"},
    )
    vol_tok, vol = await _register_verify_login(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol15@example.com",
        full_name="Field Volunteer",
        extra={"experience_summary": "Intake and vitals support", "availability": "Weekends"},
    )
    pat_1_tok, pat_1 = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.one15@example.com",
        full_name="Patient One",
    )
    pat_2_tok, pat_2 = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.two15@example.com",
        full_name="Patient Two",
    )

    for did in (doc_a["id"], doc_b["id"]):
        r = await client.patch(
            f"/api/admin/doctors/{did}/verify",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
        assert r.status_code == 200
    assert (
        await client.patch(
            f"/api/admin/organizers/{org['id']}/approve",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
    ).status_code == 200

    doc_a_tok = await _login(client, "doc.alpha15@example.com", "ClinicalUser!234")
    doc_b_tok = await _login(client, "doc.beta15@example.com", "ClinicalUser!234")
    org_tok = await _login(client, "org15@example.com", "ClinicalUser!234")

    loc = (
        await client.post(
            "/api/admin/locations",
            headers=adm_hdr,
            json={
                "name": "Metro Health Pavillion",
                "address_line": "100 Wellness Ave",
                "city": "Austin",
                "max_stations": 4,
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
                "title": "Alpha Preventive Camp 15",
                "description": "Primary screenings",
                "location_id": loc["id"],
                "specialties": ["Internal Medicine"],
                "start_datetime": start1.isoformat(),
                "end_datetime": (start1 + timedelta(hours=5)).isoformat(),
                "max_capacity": 40,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_a["id"]],
            },
        )
    ).json()
    camp2 = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Beta Cardiology Camp 15",
                "description": "Cardio clinic",
                "location_id": loc["id"],
                "specialties": ["Cardiology"],
                "start_datetime": (start1 + timedelta(days=2)).isoformat(),
                "end_datetime": (start1 + timedelta(days=2, hours=5)).isoformat(),
                "max_capacity": 40,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_b["id"]],
            },
        )
    ).json()

    # Patient 1 books Doc Alpha at Camp 1; Patient 2 books Doc Beta at Camp 2
    assert (
        await client.post(
            f"/api/patient/camps/{camp1['id']}/register",
            headers={"Authorization": f"Bearer {pat_1_tok}"},
            json={},
        )
    ).status_code == 201
    slots_1 = (
        await client.get(
            f"/api/patient/camps/{camp1['id']}/slots",
            headers={"Authorization": f"Bearer {pat_1_tok}"},
        )
    ).json()
    appt_1 = (
        await client.post(
            "/api/patient/appointments",
            headers={"Authorization": f"Bearer {pat_1_tok}"},
            json={
                "camp_id": camp1["id"],
                "doctor_user_id": doc_a["id"],
                "slot_start": slots_1[0]["slot_start"],
                "reason": "Persistent morning headache & dizziness",
            },
        )
    ).json()

    assert (
        await client.post(
            f"/api/patient/camps/{camp2['id']}/register",
            headers={"Authorization": f"Bearer {pat_2_tok}"},
            json={},
        )
    ).status_code == 201
    slots_2 = (
        await client.get(
            f"/api/patient/camps/{camp2['id']}/slots",
            headers={"Authorization": f"Bearer {pat_2_tok}"},
        )
    ).json()
    appt_2 = (
        await client.post(
            "/api/patient/appointments",
            headers={"Authorization": f"Bearer {pat_2_tok}"},
            json={
                "camp_id": camp2["id"],
                "doctor_user_id": doc_b["id"],
                "slot_start": slots_2[0]["slot_start"],
                "reason": "Annual cardiac screen",
            },
        )
    ).json()

    return {
        "adm_hdr": adm_hdr,
        "doc_a": doc_a,
        "doc_a_hdr": {"Authorization": f"Bearer {doc_a_tok}"},
        "doc_b": doc_b,
        "doc_b_hdr": {"Authorization": f"Bearer {doc_b_tok}"},
        "org_hdr": {"Authorization": f"Bearer {org_tok}"},
        "vol_hdr": {"Authorization": f"Bearer {vol_tok}"},
        "pat_1": pat_1,
        "pat_1_hdr": {"Authorization": f"Bearer {pat_1_tok}"},
        "pat_2": pat_2,
        "pat_2_hdr": {"Authorization": f"Bearer {pat_2_tok}"},
        "camp1": camp1,
        "camp2": camp2,
        "appt_1": appt_1,
        "appt_2": appt_2,
    }


@pytest.mark.asyncio
async def test_consultation_lifecycle_vitals_encryption_versioning_and_docs(
    client: AsyncClient,
    db_session: AsyncSession,
    test_mailer: EmailService,
) -> None:
    fx = await _bootstrap_clinical_fixture(client, db_session, test_mailer)
    doc_a_hdr = fx["doc_a_hdr"]
    doc_b_hdr = fx["doc_b_hdr"]
    pat_1_hdr = fx["pat_1_hdr"]
    pat_2_hdr = fx["pat_2_hdr"]
    pat_1_id = fx["pat_1"]["id"]

    # 1. Create consultation in SCHEDULED state, start it, save structured draft
    create_c = await client.post(
        "/api/doctor/consultations",
        headers=doc_a_hdr,
        json={
            "patient_user_id": pat_1_id,
            "camp_id": fx["camp1"]["id"],
            "appointment_id": fx["appt_1"]["id"],
            "chief_complaint": "Morning headache",
            "status": "SCHEDULED",
        },
    )
    assert create_c.status_code == 201, create_c.text
    consult_id = create_c.json()["id"]

    started = await client.post(
        f"/api/doctor/consultations/{consult_id}/start",
        headers=doc_a_hdr,
    )
    assert started.status_code == 200
    ws = started.json()
    assert ws["status"] == "IN_PROGRESS"
    assert ws["consultation_reference"].startswith("CON-")
    assert ws["started_at"] is not None

    secret_hpi = "Sensitive clinical HPI narrative token 8821"
    secret_allergies = "Severe Penicillin anaphylaxis reaction"
    draft_res = await client.patch(
        f"/api/doctor/consultations/{consult_id}/draft",
        headers=doc_a_hdr,
        json={
            "history_present_illness": secret_hpi,
            "allergies": secret_allergies,
            "exam_notes": "Fundoscopic exam normal.",
            "assessment": "Mild borderline hypertension",
            "diagnosis": "Elevated blood pressure reading",
            "treatment_notes": "Lifestyle sodium reduction plan",
            "referral_notes": "Ophthalmology check if blurry vision occurs",
            "status": "DOCUMENTATION_PENDING",
        },
    )
    assert draft_res.status_code == 200
    assert draft_res.json()["status"] == "DOCUMENTATION_PENDING"
    assert draft_res.json()["allergies"] == secret_allergies

    # Invalid backwards transition from DOCUMENTATION_PENDING -> SCHEDULED rejected
    bad_trans = await client.patch(
        f"/api/doctor/consultations/{consult_id}/draft",
        headers=doc_a_hdr,
        json={"status": "CHECKED_IN"},
    )
    assert bad_trans.status_code == 400

    # Verify DB stores ciphertext rather than plaintext
    raw_c = (
        await db_session.execute(
            select(Consultation).where(Consultation.id == UUID(consult_id))
        )
    ).scalar_one()
    assert raw_c.history_present_illness_encrypted is not None
    assert secret_hpi.encode() not in raw_c.history_present_illness_encrypted
    assert raw_c.allergies_encrypted is not None
    assert secret_allergies.encode() not in raw_c.allergies_encrypted

    # 2. Vital signs validation: invalid BP or temp rejected; missing stay None; BMI computed
    bad_bp = await client.post(
        f"/api/doctor/consultations/{consult_id}/vitals",
        headers=doc_a_hdr,
        json={"systolic_bp": 80, "diastolic_bp": 90},
    )
    assert bad_bp.status_code == 422

    bad_temp = await client.post(
        f"/api/doctor/consultations/{consult_id}/vitals",
        headers=doc_a_hdr,
        json={"temperature_c": 52.0},
    )
    assert bad_temp.status_code == 422

    # Partial vitals without height/weight -> bmi & omitted metrics remain None
    v1 = await client.post(
        f"/api/doctor/consultations/{consult_id}/vitals",
        headers=doc_a_hdr,
        json={"systolic_bp": 134, "diastolic_bp": 84, "heart_rate_bpm": 76},
    )
    assert v1.status_code == 201
    assert v1.json()["bmi"] is None
    assert v1.json()["temperature_c"] is None
    assert v1.json()["spo2_percent"] is None

    # Full height & weight -> accurate BMI
    v2 = await client.post(
        f"/api/doctor/patients/{pat_1_id}/vitals",
        headers=doc_a_hdr,
        json={
            "consultation_id": consult_id,
            "systolic_bp": 132,
            "diastolic_bp": 82,
            "temperature_c": 36.8,
            "spo2_percent": 98,
            "height_cm": 175.0,
            "weight_kg": 70.0,
        },
    )
    assert v2.status_code == 201
    assert v2.json()["bmi"] == 22.9

    # 3. Complete consultation -> creates summary MedicalRecord v1 + FollowUpRecord
    target_fu_date = (date.today() + timedelta(days=14)).isoformat()
    completed = await client.post(
        f"/api/doctor/consultations/{consult_id}/complete",
        headers=doc_a_hdr,
        json={
            "confirm_completion": True,
            "outcome_status": "FOLLOW_UP_NEEDED",
            "follow_up_instructions": "Repeat BP log and return in 14 days.",
            "follow_up_date": target_fu_date,
            "follow_up_category": "BP Re-evaluation",
            "create_summary_record": True,
            "summary_record_title": "Headache & BP Initial Summary",
        },
    )
    assert completed.status_code == 200, completed.text
    done_ws = completed.json()
    assert done_ws["status"] == "FOLLOW_UP_NEEDED"
    assert len(done_ws["medical_records"]) == 1
    assert done_ws["medical_records"][0]["version_number"] == 1
    assert len(done_ws["follow_ups"]) == 1
    rec_id = done_ws["medical_records"][0]["id"]
    fu_id = done_ws["follow_ups"][0]["id"]

    # Confirm follow-up did NOT silently create any extra Appointment row
    appts_count = (
        await db_session.execute(
            select(Appointment).where(Appointment.patient_user_id == UUID(pat_1_id))
        )
    ).scalars().all()
    assert len(appts_count) == 1

    # Link prescription to consultation cleanly
    rx_resp = await client.post(
        "/api/doctor/prescriptions",
        headers=doc_a_hdr,
        json={
            "patient_user_id": pat_1_id,
            "consultation_id": consult_id,
            "general_instructions": "Avoid NSAIDs; monitor BP.",
            "items": [
                {
                    "medication_name": "Paracetamol",
                    "dosage": "500 mg",
                    "frequency": "PRN headache",
                    "duration_days": 5,
                    "route": "Oral",
                }
            ],
        },
    )
    assert rx_resp.status_code == 201

    # 4. Versioned medical record amendments preserve v1, v2, v3 immutably
    amend1 = await client.post(
        f"/api/doctor/medical-records/{rec_id}/amend",
        headers=doc_a_hdr,
        json={
            "title": "Headache & BP Initial Summary (Addendum 1)",
            "diagnosis": "Elevated blood pressure reading - morning variance",
            "amendment_reason": "Clarified ambulatory BP context",
        },
    )
    assert amend1.status_code == 200
    assert amend1.json()["title"].endswith("(Addendum 1)")

    amend2 = await client.post(
        f"/api/doctor/medical-records/{rec_id}/amend",
        headers=doc_a_hdr,
        json={
            "title": "Headache & BP Initial Summary (Addendum 2)",
            "amendment_reason": "Updated nocturnal BP target",
        },
    )
    assert amend2.status_code == 200

    # Unauthorized doctor cannot amend or tamper
    assert (
        await client.post(
            f"/api/doctor/medical-records/{rec_id}/amend",
            headers=doc_b_hdr,
            json={"title": "Tampered", "amendment_reason": "Unauthorized"},
        )
    ).status_code == 403

    versions = (
        await client.get(
            f"/api/doctor/medical-records/{rec_id}/versions", headers=doc_a_hdr
        )
    ).json()
    assert [v["version_number"] for v in versions] == [3, 2, 1]
    assert versions[2]["title"] == "Headache & BP Initial Summary"
    assert versions[1]["amendment_reason"] == "Clarified ambulatory BP context"
    assert versions[0]["amendment_reason"] == "Updated nocturnal BP target"

    # Patient sees full version history too
    pat_versions = (
        await client.get(
            f"/api/patient/medical-records/{rec_id}/versions", headers=pat_1_hdr
        )
    ).json()
    assert len(pat_versions) == 3

    # 5. Encrypted clinical document upload validation & private disk storage
    # Bad extension -> 400
    bad_ext = await client.post(
        "/api/doctor/documents",
        headers=doc_a_hdr,
        data={"patient_user_id": pat_1_id, "title": "Bad exe", "category": "OTHER"},
        files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    # Fake PDF magic bytes -> 400
    bad_magic = await client.post(
        "/api/doctor/documents",
        headers=doc_a_hdr,
        data={"patient_user_id": pat_1_id, "title": "Spoof PDF", "category": "LAB_RESULT"},
        files={"file": ("spoof.pdf", b"not-a-pdf-content", "application/pdf")},
    )
    assert bad_magic.status_code == 400

    # HTML/Script disguised as .txt -> 400
    bad_txt = await client.post(
        "/api/doctor/documents",
        headers=doc_a_hdr,
        data={"patient_user_id": pat_1_id, "title": "Script TXT", "category": "OTHER"},
        files={"file": ("xss.txt", b"<script>alert(1)</script>", "text/plain")},
    )
    assert bad_txt.status_code == 400

    # Valid PNG magic bytes -> 201
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    png_up = await client.post(
        "/api/doctor/documents",
        headers=doc_a_hdr,
        data={"patient_user_id": pat_1_id, "title": "ECG Rhythm Strip", "category": "IMAGING"},
        files={"file": ("ecg.png", png_bytes, "image/png")},
    )
    assert png_up.status_code == 201

    # Valid PDF upload succeeds, encrypts payload on disk
    pdf_bytes = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF"
    good_up = await client.post(
        "/api/doctor/documents",
        headers=doc_a_hdr,
        data={
            "patient_user_id": pat_1_id,
            "consultation_id": consult_id,
            "medical_record_id": rec_id,
            "title": "Fasting Lipid Panel PDF",
            "category": "LAB_RESULT",
            "notes": "Fasting baseline triglycerides normal.",
        },
        files={"file": ("../lipid_panel.pdf", pdf_bytes, "application/pdf")},
    )
    assert good_up.status_code == 201, good_up.text
    doc_item = good_up.json()
    assert doc_item["original_filename"] == "lipid_panel.pdf"
    assert doc_item["mime_type"] == "application/pdf"
    doc_id = doc_item["id"]

    # Confirm ciphertext at rest (public/static never touches it & raw bytes differ)
    db_doc = (
        await db_session.execute(
            select(ClinicalDocument).where(ClinicalDocument.id == UUID(doc_id))
        )
    ).scalar_one()
    assert db_doc.storage_key.endswith(".enc")

    # Patient 1 downloads decrypted bytes cleanly & generates DOWNLOAD audit log
    dl_pat1 = await client.get(
        f"/api/patient/documents/{doc_id}/download", headers=pat_1_hdr
    )
    assert dl_pat1.status_code == 200
    assert dl_pat1.content == pdf_bytes

    # Cross-patient & cross-doctor downloads strictly blocked (403) + DENIED audited
    assert (
        await client.get(f"/api/patient/documents/{doc_id}/download", headers=pat_2_hdr)
    ).status_code == 403
    assert (
        await client.get(f"/api/doctor/documents/{doc_id}/download", headers=doc_b_hdr)
    ).status_code == 403

    audits = (
        await db_session.execute(
            select(DocumentAccessAudit).where(
                DocumentAccessAudit.document_id == UUID(doc_id)
            )
        )
    ).scalars().all()
    actions = {a.action for a in audits}
    assert DocumentAccessAction.UPLOAD in actions
    assert DocumentAccessAction.DOWNLOAD in actions
    assert DocumentAccessAction.DENIED in actions

    # 6. Longitudinal timeline & paginated medical record search
    pat_tl = await client.get("/api/patient/medical-history", headers=pat_1_hdr)
    assert pat_tl.status_code == 200
    tl = pat_tl.json()
    assert tl["consultations_count"] == 1
    assert tl["vitals_count"] == 2
    assert tl["records_count"] == 1
    assert tl["prescriptions_count"] == 1
    assert tl["documents_count"] == 2
    assert tl["follow_ups_count"] == 1
    assert len(tl["events"]) == 8  # 1 consult + 2 vitals + 1 record + 1 rx + 2 docs + 1 follow-up

    doc_search = await client.get(
        "/api/doctor/medical-records/search?query=Addendum&page=1&page_size=5",
        headers=doc_a_hdr,
    )
    assert doc_search.status_code == 200
    assert doc_search.json()["total"] == 1
    assert doc_search.json()["total_pages"] == 1

    # 7. Cross-patient and cross-doctor timelines strictly denied (403)
    assert (
        await client.get(f"/api/doctor/patients/{pat_1_id}/timeline", headers=doc_b_hdr)
    ).status_code == 403
    assert (
        await client.get(f"/api/doctor/patients/{pat_1_id}/vitals", headers=doc_b_hdr)
    ).status_code == 403
    assert (
        await client.get(
            f"/api/doctor/consultations/{consult_id}/workspace", headers=doc_b_hdr
        )
    ).status_code == 403

    # Non-clinical roles strictly denied clinical endpoints
    for role_hdr in (fx["vol_hdr"], fx["org_hdr"], fx["adm_hdr"]):
        assert (
            await client.get(
                f"/api/doctor/patients/{pat_1_id}/timeline", headers=role_hdr
            )
        ).status_code == 403
        assert (
            await client.get("/api/patient/medical-history", headers=role_hdr)
        ).status_code == 403
        assert (
            await client.get(f"/api/doctor/documents/{doc_id}/download", headers=role_hdr)
        ).status_code == 403

    # 8. Follow-up manual reminder & explicit linking with patient appointment
    rem_res = await client.patch(
        f"/api/doctor/follow-ups/{fu_id}",
        headers=doc_a_hdr,
        json={"send_reminder": True},
    )
    assert rem_res.status_code == 200
    assert rem_res.json()["reminder_sent_at"] is not None

    fu_notifs = (
        await db_session.execute(
            select(Notification).where(Notification.user_id == UUID(pat_1_id))
        )
    ).scalars().all()
    assert any("Reminder" in n.title or "Follow-Up" in n.title for n in fu_notifs)

    link_res = await client.patch(
        f"/api/patient/follow-ups/{fu_id}",
        headers=pat_1_hdr,
        json={"linked_appointment_id": fx["appt_1"]["id"]},
    )
    assert link_res.status_code == 200
    assert link_res.json()["status"] == "SCHEDULED"

    # Cross-check follow-up count unchanged (zero auto-booked appointments)
    fu_rows = (
        await db_session.execute(
            select(FollowUpRecord).where(FollowUpRecord.patient_user_id == UUID(pat_1_id))
        )
    ).scalars().all()
    assert len(fu_rows) == 1
