"""Step 09 tests for Doctor Workspace workflows, encryption, and IDOR isolation."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.auth import AuthAuditLog
from app.models.medical_record import MedicalRecord
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "DoctorPass#2026"


async def _seed_admin(db: AsyncSession) -> User:
    admin = User(
        email="adm.doc@schcms-demo.org",
        password_hash=hash_password(STRONG_PASS),
        full_name="Workspace Admin",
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
            "phone": "+15550199000",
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


async def test_doctor_routes_reject_non_doctor_and_unverified_doctor(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="notadoc@example.com",
        full_name="Not A Doctor",
    )
    pat_tok = await _login(client, "notadoc@example.com")
    r_pat = await client.get(
        "/api/doctor/overview", headers={"Authorization": f"Bearer {pat_tok}"}
    )
    assert r_pat.status_code == 403

    await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="pendingdoc@example.com",
        full_name="Pending Clinician",
        extra={
            "license_number": "DOC-PEND-001",
            "qualifications": "MBBS",
            "specialization": "General Medicine",
        },
    )
    pend_tok = await _login(client, "pendingdoc@example.com")
    for path in (
        "/api/doctor/overview",
        "/api/doctor/appointments",
        "/api/doctor/prescriptions",
        "/api/doctor/medical-records",
    ):
        denied = await client.get(path, headers={"Authorization": f"Bearer {pend_tok}"})
        assert denied.status_code == 403


async def test_doctor_clinical_workflows_and_strict_idor_isolation(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.doc@schcms-demo.org")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    # 2 Verified Doctors + 2 Patients
    doc_a_res = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.alpha@example.com",
        full_name="Dr. Alpha Verma",
        extra={
            "license_number": "LIC-ALPHA-901",
            "qualifications": "MBBS, MD",
            "specialization": "Internal Medicine",
        },
    )
    doc_b_res = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.beta@example.com",
        full_name="Dr. Beta Patel",
        extra={
            "license_number": "LIC-BETA-902",
            "qualifications": "MBBS",
            "specialization": "Pediatrics",
        },
    )
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.one@example.com",
        full_name="Patient One",
    )
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.two@example.com",
        full_name="Patient Two",
    )

    # Admin verifies both doctors
    for d_id in (doc_a_res["user"]["id"], doc_b_res["user"]["id"]):
        assert (
            await client.patch(
                f"/api/admin/doctors/{d_id}/verify",
                headers=adm_hdr,
                json={"decision": "APPROVED"},
            )
        ).status_code == 200

    doc_a_tok = await _login(client, "doc.alpha@example.com")
    doc_b_tok = await _login(client, "doc.beta@example.com")
    pat_1_tok = await _login(client, "pat.one@example.com")
    pat_2_tok = await _login(client, "pat.two@example.com")
    doc_a_hdr = {"Authorization": f"Bearer {doc_a_tok}"}
    doc_b_hdr = {"Authorization": f"Bearer {doc_b_tok}"}
    pat_1_hdr = {"Authorization": f"Bearer {pat_1_tok}"}
    pat_2_hdr = {"Authorization": f"Bearer {pat_2_tok}"}

    # Admin creates Venue + Camp 1 (Doc Alpha) + Camp 2 (Doc Beta)
    loc = (
        await client.post(
            "/api/admin/locations",
            headers=adm_hdr,
            json={
                "name": "East Clinical Center",
                "address_line": "42 Health Blvd",
                "city": "Austin",
                "max_stations": 4,
            },
        )
    ).json()
    now = datetime.now(UTC)
    camp1_start = (now + timedelta(days=1)).replace(
        hour=9, minute=0, second=0, microsecond=0
    )
    camp1 = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Alpha Preventive Camp",
                "description": "Primary screenings",
                "location_id": loc["id"],
                "specialties": ["Internal Medicine"],
                "start_datetime": camp1_start.isoformat(),
                "end_datetime": (camp1_start + timedelta(hours=5)).isoformat(),
                "max_capacity": 40,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_a_res["user"]["id"]],
            },
        )
    ).json()
    camp2 = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Beta Pediatric Camp",
                "description": "Pediatric checkups",
                "location_id": loc["id"],
                "specialties": ["Pediatrics"],
                "start_datetime": (camp1_start + timedelta(days=2)).isoformat(),
                "end_datetime": (camp1_start + timedelta(days=2, hours=5)).isoformat(),
                "max_capacity": 40,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_b_res["user"]["id"]],
            },
        )
    ).json()

    # Patient One books Doc Alpha at Camp 1; Patient Two books Doc Beta at Camp 2
    assert (
        await client.post(
            f"/api/patient/camps/{camp1['id']}/register", headers=pat_1_hdr, json={}
        )
    ).status_code == 201
    slots_1 = (
        await client.get(f"/api/patient/camps/{camp1['id']}/slots", headers=pat_1_hdr)
    ).json()
    appt_1 = (
        await client.post(
            "/api/patient/appointments",
            headers=pat_1_hdr,
            json={
                "camp_id": camp1["id"],
                "doctor_user_id": doc_a_res["user"]["id"],
                "slot_start": slots_1[0]["slot_start"],
                "reason": "Elevated blood pressure follow-up",
            },
        )
    ).json()

    assert (
        await client.post(
            f"/api/patient/camps/{camp2['id']}/register", headers=pat_2_hdr, json={}
        )
    ).status_code == 201
    slots_2 = (
        await client.get(f"/api/patient/camps/{camp2['id']}/slots", headers=pat_2_hdr)
    ).json()
    appt_2 = (
        await client.post(
            "/api/patient/appointments",
            headers=pat_2_hdr,
            json={
                "camp_id": camp2["id"],
                "doctor_user_id": doc_b_res["user"]["id"],
                "slot_start": slots_2[0]["slot_start"],
                "reason": "Pediatric immunization",
            },
        )
    ).json()

    # 1. Overview & Appointments for Doc Alpha
    ov_a = (await client.get("/api/doctor/overview", headers=doc_a_hdr)).json()
    assert ov_a["upcoming_appointments"] == 1
    assert ov_a["assigned_camps"] == 1
    assert ov_a["verification_status"] == "APPROVED"

    appts_a = (await client.get("/api/doctor/appointments", headers=doc_a_hdr)).json()
    assert appts_a["total"] == 1
    assert appts_a["items"][0]["id"] == appt_1["id"]

    # 2. Cross-doctor IDOR on Appointment, Camp, and Patient Workspace
    assert (
        await client.get(f"/api/doctor/appointments/{appt_2['id']}", headers=doc_a_hdr)
    ).status_code == 403
    assert (
        await client.get(f"/api/doctor/camps/{camp2['id']}", headers=doc_a_hdr)
    ).status_code == 403
    pat_2_id = appt_2["id"]  # lookup Patient Two's user_id via pat2 profile:
    pat_2_profile = (await client.get("/api/patient/profile", headers=pat_2_hdr)).json()
    assert (
        await client.get(
            f"/api/doctor/patients/{pat_2_profile['user_id']}", headers=doc_a_hdr
        )
    ).status_code == 403
    del pat_2_id

    # 3. Doc Alpha confirms attendance and starts consultation (stays IN_PROGRESS)
    checked = (
        await client.patch(
            f"/api/doctor/appointments/{appt_1['id']}",
            headers=doc_a_hdr,
            json={"action": "CONFIRM_ATTENDANCE", "attendance_status": "CHECKED_IN"},
        )
    ).json()
    assert checked["attendance_status"] == "CHECKED_IN"

    started = (
        await client.patch(
            f"/api/doctor/appointments/{appt_1['id']}",
            headers=doc_a_hdr,
            json={"action": "START_CONSULTATION"},
        )
    ).json()
    consult_id = started["consultation_id"]
    assert consult_id is not None
    assert started["consultation_status"] == "IN_PROGRESS"

    # Attempt premature completion without confirm_completion=True -> 400
    bad_complete = await client.patch(
        f"/api/doctor/consultations/{consult_id}",
        headers=doc_a_hdr,
        json={"status": "COMPLETED", "confirm_completion": False},
    )
    assert bad_complete.status_code == 400

    # Save notes, then explicitly complete consultation
    updated_c = (
        await client.patch(
            f"/api/doctor/consultations/{consult_id}",
            headers=doc_a_hdr,
            json={
                "observations": "BP 138/88 mmHg, regular heart rate.",
                "diagnosis": "Stage 1 Hypertension (mild)",
                "treatment_notes": "Low-sodium diet & 30-day BP log.",
                "follow_up_instructions": "Repeat BP measurement in 2 weeks.",
                "status": "FOLLOW_UP_NEEDED",
                "confirm_completion": True,
            },
        )
    ).json()
    assert updated_c["status"] == "FOLLOW_UP_NEEDED"
    assert updated_c["completed_at"] is not None

    # Linked appointment becomes COMPLETED
    appt_after = (
        await client.get(f"/api/doctor/appointments/{appt_1['id']}", headers=doc_a_hdr)
    ).json()
    assert appt_after["status"] == "COMPLETED"

    # 4. Issue multi-medication prescription -> patient sees it, Doc Beta blocked (403)
    pat_1_profile = (await client.get("/api/patient/profile", headers=pat_1_hdr)).json()
    rx_resp = await client.post(
        "/api/doctor/prescriptions",
        headers=doc_a_hdr,
        json={
            "patient_user_id": pat_1_profile["user_id"],
            "consultation_id": consult_id,
            "general_instructions": "Monitor home BP every morning.",
            "items": [
                {
                    "medication_name": "Amlodipine",
                    "dosage": "5 mg",
                    "frequency": "Once daily",
                    "duration_days": 30,
                    "route": "Oral",
                    "instructions": "Take after breakfast",
                },
                {
                    "medication_name": "Magnesium Glycinate",
                    "dosage": "200 mg",
                    "frequency": "Nightly",
                    "duration_days": 14,
                    "route": "Oral",
                },
            ],
        },
    )
    assert rx_resp.status_code == 201, rx_resp.text
    rx = rx_resp.json()
    assert len(rx["items"]) == 2
    assert rx["items"][0]["route"] == "Oral"

    dl_doc = await client.get(
        f"/api/doctor/prescriptions/{rx['id']}/download", headers=doc_a_hdr
    )
    assert dl_doc.status_code == 200
    assert "Amlodipine" in dl_doc.text

    # Cross-doctor prescription download IDOR -> 403
    assert (
        await client.get(
            f"/api/doctor/prescriptions/{rx['id']}/download", headers=doc_b_hdr
        )
    ).status_code == 403

    # Patient receives prescription + notification
    pat_rx_list = (
        await client.get("/api/patient/prescriptions", headers=pat_1_hdr)
    ).json()
    assert len(pat_rx_list) == 1
    assert pat_rx_list[0]["prescription_code"] == rx["prescription_code"]

    # 5. Create encrypted Medical Record, verify DB stores ciphertext, allow author amendment only
    secret_phrase = "Distinct clinical secret diagnostic finding 7492"
    rec_resp = await client.post(
        "/api/doctor/medical-records",
        headers=doc_a_hdr,
        json={
            "patient_user_id": pat_1_profile["user_id"],
            "consultation_id": consult_id,
            "record_type": "CONSULTATION_SUMMARY",
            "title": "Hypertension Baseline Workup",
            "summary": secret_phrase,
            "observations": "Baseline ECG sinus rhythm.",
            "diagnosis": "Mild primary hypertension",
            "follow_up_instructions": "Return in 14 days.",
        },
    )
    assert rec_resp.status_code == 201
    rec = rec_resp.json()
    raw_rec = (
        await db_session.execute(
            select(MedicalRecord).where(MedicalRecord.id == UUID(rec["id"]))
        )
    ).scalar_one()
    assert secret_phrase.encode() not in raw_rec.encrypted_summary

    # Author amends record with reason; Doc Beta cannot amend
    assert (
        await client.patch(
            f"/api/doctor/medical-records/{rec['id']}",
            headers=doc_b_hdr,
            json={"title": "Tampered", "amendment_reason": "Unauthorized edit"},
        )
    ).status_code == 403
    amended = (
        await client.patch(
            f"/api/doctor/medical-records/{rec['id']}",
            headers=doc_a_hdr,
            json={
                "title": "Hypertension Baseline Workup (Amended)",
                "amendment_reason": "Clarified ECG lead notation",
            },
        )
    ).json()
    assert amended["title"].endswith("(Amended)")

    # 6. Availability slot creation & overlap check + camp detail + profile update
    slot_a = await client.post(
        "/api/doctor/availability",
        headers=doc_a_hdr,
        json={
            "camp_id": camp1["id"],
            "slot_start": (camp1_start + timedelta(hours=1)).isoformat(),
            "slot_end": (camp1_start + timedelta(hours=3)).isoformat(),
            "max_appointments": 4,
            "notes": "Morning screening block",
        },
    )
    assert slot_a.status_code == 201
    overlap = await client.post(
        "/api/doctor/availability",
        headers=doc_a_hdr,
        json={
            "camp_id": camp1["id"],
            "slot_start": (camp1_start + timedelta(hours=2)).isoformat(),
            "slot_end": (camp1_start + timedelta(hours=4)).isoformat(),
            "max_appointments": 2,
        },
    )
    assert overlap.status_code == 409

    camp_detail = (
        await client.get(f"/api/doctor/camps/{camp1['id']}", headers=doc_a_hdr)
    ).json()
    assert camp_detail["camp"]["id"] == camp1["id"]
    assert len(camp_detail["registrations"]) == 1

    prof = (
        await client.patch(
            "/api/doctor/profile",
            headers=doc_a_hdr,
            json={
                "full_name": "Dr. Alpha Verma",
                "qualifications": "MBBS, MD, FACC",
                "specialization": "Cardiology & Internal Medicine",
                "years_experience": 11,
                "bio": "Community cardiovascular outreach specialist.",
                "availability_status": "AVAILABLE",
            },
        )
    ).json()
    assert prof["years_experience"] == 11
    assert prof["verification_status"] == "APPROVED"

    # Confirm security IDOR blocks were recorded in audit log
    audits = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.outcome == "DENIED")
        )
    ).scalars().all()
    assert any(a.action == "DOCTOR_IDOR_BLOCKED" for a in audits)
