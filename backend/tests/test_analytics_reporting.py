"""Step 19 verification tests: SQL analytics math, RBAC, privacy, exports & schedules."""

import io
import json
import time
import zipfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import encrypt_field, hash_password
from app.main import app
from app.models import (
    AccountStatus,
    AuthAuditLog,
    CampChecklistItem,
    CampRegistration,
    CampVolunteerAssignment,
    ChecklistPhase,
    Consultation,
    ConsultationStatus,
    HealthCamp,
    Prescription,
    PrescriptionItem,
    PrescriptionStatus,
    RegistrationStatus,
    User,
    UserRole,
    VolunteerAssignmentStatus,
    VolunteerTask,
    VolunteerTaskPriority,
    VolunteerTaskStatus,
)
from app.services.email_service import EmailService
from app.services.report_export_service import sanitize_spreadsheet_cell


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
        "password": "StatUser!234",
        "confirm_password": "StatUser!234",
        "phone": "+15550199999",
        "privacy_consent": True,
        "full_name": full_name,
        "role": role,
    }
    if extra:
        payload.update(extra)
    reg = await client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    verify_msg = next(
        m for m in reversed(mailer.outbox) if m.to_email == email and "token=" in m.body
    )
    tok = verify_msg.body.split("token=")[1].splitlines()[0].strip()
    assert (await client.post("/api/auth/verify-email", json={"token": tok})).status_code == 200
    login = await client.post("/api/auth/login", json={"email": email, "password": "StatUser!234"})
    assert login.status_code == 200
    body = login.json()
    return body["access_token"], body["user"]


async def _seed_admin(db_session: AsyncSession) -> None:
    db_session.add(
        User(
            email="adm.stat19@example.com",
            password_hash=hash_password("StatAdmin!234"),
            full_name="Analytics Chief Admin",
            role=UserRole.ADMIN,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=datetime.now(UTC),
        )
    )
    await db_session.commit()


async def _login(client: AsyncClient, email: str, password: str) -> str:
    res = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


@pytest.mark.asyncio
async def test_advanced_analytics_permissions_accuracy_exports_and_insights(
    client: AsyncClient,
    db_session: AsyncSession,
    test_mailer: EmailService,
    tmp_path: Path,
) -> None:
    orig_get_settings = app.dependency_overrides.get(get_settings)
    base_cfg = orig_get_settings() if orig_get_settings is not None else Settings(app_env="test")
    custom_cfg = Settings(
        app_env="test",
        clinical_storage_dir=base_cfg.clinical_storage_dir,
        analytics_reports_dir=str(tmp_path / "analytics_reports"),
        analytics_max_export_rows=5,
    )
    app.dependency_overrides[get_settings] = lambda: custom_cfg

    try:
        # 0. Unit verify CSV formula injection neutralization
        assert sanitize_spreadsheet_cell("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
        assert sanitize_spreadsheet_cell("+SUM(A1:A2)") == "'+SUM(A1:A2)"
        assert sanitize_spreadsheet_cell("-100") == "'-100"
        assert sanitize_spreadsheet_cell("@IMPORTXML") == "'@IMPORTXML"

        await _seed_admin(db_session)
        adm_tok = await _login(client, "adm.stat19@example.com", "StatAdmin!234")
        adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

        _, org_a = await _register_verify_login(
            client,
            test_mailer,
            role="ORGANIZER",
            email="org.a19@example.com",
            full_name="Org Alpha BI",
            extra={"organization_name": '=HYPERLINK("https://evil.example","OrgA")'},
        )
        _, org_b = await _register_verify_login(
            client,
            test_mailer,
            role="ORGANIZER",
            email="org.b19@example.com",
            full_name="Org Beta BI",
            extra={"organization_name": "Beta Trust"},
        )
        _, doc_1 = await _register_verify_login(
            client,
            test_mailer,
            role="DOCTOR",
            email="doc.stat19@example.com",
            full_name="Dr. Stat Clinician",
            extra={
                "license_number": "MD-ST-1901",
                "qualifications": "MD",
                "specialization": "Cardiology",
            },
        )
        vol_tok, vol_1 = await _register_verify_login(
            client,
            test_mailer,
            role="VOLUNTEER",
            email="vol.stat19@example.com",
            full_name="Vol Stat",
            extra={"experience_summary": "Intake", "availability": "Weekdays"},
        )
        pat1_tok, pat_1 = await _register_verify_login(
            client,
            test_mailer,
            role="PATIENT",
            email="pat.stat1@example.com",
            full_name="Patient Secret Name 1",
        )
        pat2_tok, _ = await _register_verify_login(
            client,
            test_mailer,
            role="PATIENT",
            email="pat.stat2@example.com",
            full_name="Patient Secret Name 2",
        )

        assert (
            await client.patch(
                f"/api/admin/doctors/{doc_1['id']}/verify",
                headers=adm_hdr,
                json={"decision": "APPROVED"},
            )
        ).status_code == 200
        for oid in (org_a["id"], org_b["id"]):
            assert (
                await client.patch(
                    f"/api/admin/organizers/{oid}/approve",
                    headers=adm_hdr,
                    json={"decision": "APPROVED"},
                )
            ).status_code == 200

        org_a_hdr = {
            "Authorization": f"Bearer {await _login(client, 'org.a19@example.com', 'StatUser!234')}"
        }
        org_b_hdr = {
            "Authorization": f"Bearer {await _login(client, 'org.b19@example.com', 'StatUser!234')}"
        }
        doc_token = await _login(client, "doc.stat19@example.com", "StatUser!234")
        doc_hdr = {"Authorization": f"Bearer {doc_token}"}
        vol_hdr = {"Authorization": f"Bearer {vol_tok}"}
        pat1_hdr = {"Authorization": f"Bearer {pat1_tok}"}
        pat2_hdr = {"Authorization": f"Bearer {pat2_tok}"}

        # 1. Non-admin & Non-organizer RBAC rejections
        for bad_hdr in (doc_hdr, vol_hdr, pat1_hdr):
            assert (
                await client.get("/api/admin/analytics/overview", headers=bad_hdr)
            ).status_code == 403
            assert (
                await client.get("/api/admin/analytics/patients", headers=bad_hdr)
            ).status_code == 403
            assert (
                await client.get("/api/organizer/analytics/command/overview", headers=bad_hdr)
            ).status_code == 403

        assert (
            await client.get("/api/admin/analytics/overview", headers=org_a_hdr)
        ).status_code == 403

        # 2. Seed deterministic camps (incl. 0-capacity & overlapping venue), regs, appt, clinical
        loc = (
            await client.post(
                "/api/admin/locations",
                headers=adm_hdr,
                json={
                    "name": "Eastside Pavilion",
                    "address_line": "500 East Way",
                    "city": "Austin",
                    "max_stations": 4,
                },
            )
        ).json()

        now = datetime.now(UTC)
        camp_a = (
            await client.post(
                "/api/admin/camps",
                headers=adm_hdr,
                json={
                    "title": "Alpha Formula Camp =1+1",
                    "description": "Primary screening",
                    "location_id": loc["id"],
                    "organizer_id": org_a["id"],
                    "specialties": ["Cardiology"],
                    "start_datetime": (now + timedelta(days=1)).isoformat(),
                    "end_datetime": (now + timedelta(days=1, hours=4)).isoformat(),
                    "max_capacity": 10,
                    "status": "UPCOMING",
                    "doctor_user_ids": [doc_1["id"]],
                    "volunteer_user_ids": [vol_1["id"]],
                },
            )
        ).json()
        # Overlapping venue camp at same time WITHOUT doctor assignment -> triggers 2 insights!
        camp_b_res = await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Beta Zero-Cap Camp",
                "description": "Secondary clinic",
                "location_id": loc["id"],
                "organizer_id": org_b["id"],
                "specialties": ["Cardiology"],
                "start_datetime": (now + timedelta(days=1, hours=1)).isoformat(),
                "end_datetime": (now + timedelta(days=1, hours=5)).isoformat(),
                "max_capacity": 20,
                "status": "UPCOMING",
            },
        )
        assert camp_b_res.status_code == 201, camp_b_res.text
        camp_b = camp_b_res.json()
        camp_b_orm = (
            await db_session.execute(select(HealthCamp).where(HealthCamp.id == UUID(camp_b["id"])))
        ).scalar_one()
        camp_b_orm.max_capacity = 0
        await db_session.commit()

        # Patient 1 & 2 register for camp_a (1 attended, 1 cancelled -> valid=1, cancelled=1)
        assert (
            await client.post(
                f"/api/patient/camps/{camp_a['id']}/register", headers=pat1_hdr, json={}
            )
        ).status_code == 201
        assert (
            await client.post(
                f"/api/patient/camps/{camp_a['id']}/register", headers=pat2_hdr, json={}
            )
        ).status_code == 201
        regs = (await db_session.execute(select(CampRegistration))).scalars().all()
        for r in regs:
            if r.patient_user_id == UUID(pat_1["id"]):
                r.status = RegistrationStatus.ATTENDED
            else:
                r.status = RegistrationStatus.CANCELLED
        # Incomplete checklist item + completed volunteer task on camp_a
        db_session.add(
            CampChecklistItem(
                camp_id=UUID(camp_a["id"]),
                title="Verify ECG leads",
                phase=ChecklistPhase.BEFORE_CAMP,
                is_completed=False,
            )
        )
        db_session.add(
            VolunteerTask(
                camp_id=UUID(camp_a["id"]),
                volunteer_user_id=UUID(vol_1["id"]),
                title="Signage setup",
                description="Place posters",
                priority=VolunteerTaskPriority.MEDIUM,
                status=VolunteerTaskStatus.COMPLETED,
            )
        )
        # Seed confidential Consultation & Prescription (MUST NEVER leak drug name/diagnosis!)
        consult = Consultation(
            consultation_reference="CON-1901",
            camp_id=UUID(camp_a["id"]),
            patient_user_id=UUID(pat_1["id"]),
            doctor_user_id=UUID(doc_1["id"]),
            status=ConsultationStatus.COMPLETED,
            diagnosis_encrypted=encrypt_field("SECRET_DIAGNOSIS_HYPERTENSION"),
            treatment_notes_encrypted=encrypt_field("SECRET_TREATMENT_NOTES"),
        )
        db_session.add(consult)
        await db_session.flush()
        rx = Prescription(
            prescription_code="RX-1901",
            patient_user_id=UUID(pat_1["id"]),
            doctor_user_id=UUID(doc_1["id"]),
            camp_id=UUID(camp_a["id"]),
            consultation_id=consult.id,
            status=PrescriptionStatus.ISSUED,
        )
        rx.items.append(
            PrescriptionItem(
                medication_name="SECRET_MED_ATORVASTATIN",
                dosage="10 mg",
                frequency="Once daily",
                duration_days=30,
            )
        )
        db_session.add(rx)
        vol_assign = (
            await db_session.execute(
                select(CampVolunteerAssignment).where(
                    CampVolunteerAssignment.camp_id == UUID(camp_a["id"])
                )
            )
        ).scalar_one()
        vol_assign.assignment_status = VolunteerAssignmentStatus.CHECKED_IN
        vol_assign.checked_in_at = now
        await db_session.commit()

        # Book appointment for Patient 1
        slots = (
            await client.get(f"/api/patient/camps/{camp_a['id']}/slots", headers=pat1_hdr)
        ).json()
        assert (
            await client.post(
                "/api/patient/appointments",
                headers=pat1_hdr,
                json={
                    "camp_id": camp_a["id"],
                    "doctor_user_id": doc_1["id"],
                    "slot_start": slots[0]["slot_start"],
                    "reason": "Screening",
                },
            )
        ).status_code == 201

        # 3. Date range validation (422 on invalid inverted dates & excessive span)
        assert (
            await client.get(
                "/api/admin/analytics/overview?date_from=2026-12-10&date_to=2026-12-01",
                headers=adm_hdr,
            )
        ).status_code == 422

        # 4. Exact SQL aggregation & zero-capacity verification
        t0 = time.perf_counter()
        camp_stats_res = await client.get(
            "/api/admin/analytics/camps?preset=LAST_30_DAYS", headers=adm_hdr
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000
        assert camp_stats_res.status_code == 200
        assert elapsed_ms < 2500
        cs = camp_stats_res.json()
        assert cs["total_camps"] == 2
        assert cs["zero_capacity_camps"] == 1
        assert cs["total_valid_registrations"] == 1
        assert cs["cancelled_registrations"] == 1
        assert cs["camp_attendance"] == 1
        assert cs["total_registration_capacity"] == 10
        assert cs["registration_capacity_utilization_percent"] == 10.0
        zero_camp_row = next(
            r for r in cs["camp_performance"] if r["title"] == "Beta Zero-Cap Camp"
        )
        assert zero_camp_row["capacity_utilization_percent"] is None

        # 5. Cross-organization isolation for Organizer
        org_a_camps = (
            await client.get(
                "/api/organizer/analytics/command/camps?preset=LAST_30_DAYS", headers=org_a_hdr
            )
        ).json()
        assert org_a_camps["total_camps"] == 1
        assert org_a_camps["camp_performance"][0]["title"] == "Alpha Formula Camp =1+1"

        assert (
            await client.get(
                f"/api/organizer/analytics/command/camps?organization_id={org_b['id']}",
                headers=org_a_hdr,
            )
        ).status_code == 403
        assert (
            await client.get(
                f"/api/organizer/analytics/command/camps?camp_id={camp_b['id']}",
                headers=org_a_hdr,
            )
        ).status_code == 403

        # 6. Privacy preservation: zero PII/diagnoses/drugs, k>=5 cohort grouping
        pat_stats = (
            await client.get("/api/admin/analytics/patients?preset=LAST_30_DAYS", headers=adm_hdr)
        ).json()
        clin_stats = (
            await client.get(
                "/api/admin/analytics/consultations?preset=LAST_30_DAYS", headers=adm_hdr
            )
        ).json()
        dumped_all = json.dumps(pat_stats) + json.dumps(clin_stats)
        assert "Patient Secret Name 1" not in dumped_all
        assert "SECRET_DIAGNOSIS_HYPERTENSION" not in dumped_all
        assert "SECRET_MED_ATORVASTATIN" not in dumped_all
        assert clin_stats["consultation_count"] == 1
        assert clin_stats["prescription_issued_count"] == 1
        if pat_stats["city_cohort_distribution"]:
            assert all(
                c["count"] >= 5 or "Suppressed" in c["label"]
                for c in pat_stats["city_cohort_distribution"]
            )

        # 7. Rules-based Insight Engine & Comparative Analytics (0 baseline + Camp A vs Camp B)
        ins_res = (
            await client.get("/api/admin/analytics/insights?preset=LAST_30_DAYS", headers=adm_hdr)
        ).json()
        codes = {i["code"] for i in ins_res["insights"]}
        assert "INCOMPLETE_DOCTOR_ASSIGNMENT" in codes
        assert "INCOMPLETE_CAMP_CHECKLIST" in codes
        assert "VENUE_TIME_CONFLICT" in codes
        assert "LOW_CAMP_UTILIZATION" in codes
        assert all(i["source"] == "RULES_ENGINE_DETERMINISTIC" for i in ins_res["insights"])

        cmp_res = (
            await client.get(
                f"/api/admin/analytics/comparisons?preset=LAST_30_DAYS&camp_a_id={camp_a['id']}&camp_b_id={camp_b['id']}",
                headers=adm_hdr,
            )
        ).json()
        assert cmp_res["camp_a"]["title"] == "Alpha Formula Camp =1+1"
        assert cmp_res["camp_b"]["title"] == "Beta Zero-Cap Camp"
        assert any(
            d["baseline_zero"] and d["percent_change"] is None for d in cmp_res["period_deltas"]
        )

        # 8. Role-specific self-scoped endpoints
        doc_me = (await client.get("/api/analytics/me", headers=doc_hdr)).json()
        vol_me = (await client.get("/api/analytics/me", headers=vol_hdr)).json()
        pat_me = (await client.get("/api/analytics/me", headers=pat1_hdr)).json()
        assert doc_me["role"] == "DOCTOR"
        assert vol_me["role"] == "VOLUNTEER"
        assert pat_me["role"] == "PATIENT"

        # 9. Custom Report Builder & Safe Exports (CSV escape + XLSX + PDF + IDOR)
        csv_rep = await client.post(
            "/api/organizer/reports",
            headers=org_a_hdr,
            json={
                "title": "Org A Formula Camp Export",
                "report_type": "ORGANIZERS",
                "output_format": "CSV",
                "preset": "LAST_30_DAYS",
            },
        )
        assert csv_rep.status_code == 201, csv_rep.text
        csv_id = csv_rep.json()["id"]
        csv_dl = await client.get(f"/api/organizer/reports/{csv_id}/download", headers=org_a_hdr)
        assert csv_dl.status_code == 200
        assert "'=HYPERLINK" in csv_dl.text  # spreadsheet formula escaped cleanly!

        # Cross-org report download strictly rejected
        assert (
            await client.get(f"/api/organizer/reports/{csv_id}/download", headers=org_b_hdr)
        ).status_code == 403
        assert (
            await client.get(f"/api/organizer/reports/{csv_id}/download", headers=pat1_hdr)
        ).status_code == 403

        xlsx_rep = (
            await client.post(
                "/api/admin/reports",
                headers=adm_hdr,
                json={
                    "title": "Admin Excel Camps",
                    "report_type": "HEALTH_CAMPS",
                    "output_format": "XLSX",
                    "preset": "LAST_30_DAYS",
                },
            )
        ).json()
        xlsx_bytes = (
            await client.get(f"/api/admin/reports/{xlsx_rep['id']}/download", headers=adm_hdr)
        ).content
        with zipfile.ZipFile(io.BytesIO(xlsx_bytes), "r") as zf:
            names = set(zf.namelist())
            assert {
                "[Content_Types].xml",
                "xl/workbook.xml",
                "xl/worksheets/sheet1.xml",
                "xl/worksheets/sheet2.xml",
            }.issubset(names)

        pdf_rep = (
            await client.post(
                "/api/admin/reports",
                headers=adm_hdr,
                json={
                    "title": "Admin Executive PDF Summary",
                    "report_type": "HEALTH_CAMPS",
                    "output_format": "PDF",
                    "preset": "LAST_30_DAYS",
                },
            )
        ).json()
        pdf_bytes = (
            await client.get(f"/api/admin/reports/{pdf_rep['id']}/download", headers=adm_hdr)
        ).content
        assert pdf_bytes.startswith(b"%PDF-1.4")
        assert b"Page 1 of 1" in pdf_bytes

        # 10. DB-backed Scheduled Reports idempotency
        sched = await client.post(
            "/api/admin/reports/schedules",
            headers=adm_hdr,
            json={
                "title": "Daily Camp Ops Digest",
                "report_type": "HEALTH_CAMPS",
                "cadence": "DAILY",
                "output_format": "PDF",
            },
        )
        assert sched.status_code == 201
        s1 = (await client.post("/api/admin/reports/schedules/run", headers=adm_hdr)).json()
        assert s1["generated_count"] >= 1
        s2 = (await client.post("/api/admin/reports/schedules/run", headers=adm_hdr)).json()
        assert s2["generated_count"] == 0
        assert s2["skipped_duplicate_window_count"] >= 1

        # 11. Security audit verification
        audits = (await db_session.execute(select(AuthAuditLog))).scalars().all()
        actions = {a.action for a in audits}
        assert "ANALYTICS_CROSS_ORG_BLOCKED" in actions
        assert "ANALYTICS_EXPORT_IDOR_BLOCKED" in actions
        assert "ANALYTICS_REPORT_GENERATED" in actions
        assert "ANALYTICS_REPORT_DOWNLOADED" in actions
    finally:
        if orig_get_settings is not None:
            app.dependency_overrides[get_settings] = orig_get_settings
        else:
            app.dependency_overrides.pop(get_settings, None)


async def test_patient_city_distribution_groups_null_as_unspecified(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Verify PostgreSQL-safe GROUP BY coalesces NULL patient cities to 'Unspecified'."""
    from app.models.user import PatientProfile

    admin = User(
        email="adm.city.reg@example.com",
        password_hash=hash_password("AdminCity!234"),
        full_name="City Analytics Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(admin)
    null_users = [
        User(
            email=f"pat.nullcity.{idx}@example.com",
            password_hash=hash_password("PatCity!234"),
            full_name=f"Null City Patient {idx}",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=datetime.now(UTC),
        )
        for idx in range(5)
    ]
    named_users = [
        User(
            email=f"pat.namedcity.{idx}@example.com",
            password_hash=hash_password("PatCity!234"),
            full_name=f"Named City Patient {idx}",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=datetime.now(UTC),
        )
        for idx in range(5)
    ]
    db_session.add_all(null_users + named_users)
    await db_session.flush()
    db_session.add_all(
        [
            PatientProfile(user_id=u.id, patient_code=f"PAT-NULL-{idx}", city=None)
            for idx, u in enumerate(null_users)
        ]
        + [
            PatientProfile(user_id=u.id, patient_code=f"PAT-MYS-{idx}", city="Mysuru")
            for idx, u in enumerate(named_users)
        ]
    )
    await db_session.commit()

    adm_token = await _login(client, "adm.city.reg@example.com", "AdminCity!234")
    resp = await client.get(
        "/api/admin/analytics/patients",
        headers={"Authorization": f"Bearer {adm_token}"},
    )
    assert resp.status_code == 200, resp.text
    cities = {
        item["label"]: item["count"] for item in resp.json()["city_cohort_distribution"]
    }
    assert cities.get("Unspecified", 0) >= 5
    assert cities.get("Mysuru", 0) >= 5
