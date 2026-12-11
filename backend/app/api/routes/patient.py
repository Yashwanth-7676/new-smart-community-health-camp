"""Authenticated Patient Portal API routes enforcing strict patient ownership."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_roles
from app.core.security import sanitize_content_disposition_filename
from app.db.session import get_db
from app.models.medical_record import PrescriptionStatus
from app.models.operations import AppointmentStatus, NotificationCategory
from app.models.user import User, UserRole
from app.schemas.admin import NotificationListResponse, PaginatedResponse
from app.schemas.checkin import PatientDigitalPassResponse, PatientPassRequest
from app.schemas.clinical import (
    ClinicalDocumentItem,
    FollowUpItem,
    FollowUpUpdateRequest,
    MedicalRecordVersionItem,
    PatientMedicalTimelineResponse,
    VitalSignMeasurementItem,
)
from app.schemas.common import MessageResponse
from app.schemas.patient import (
    AvailableSlotItem,
    PatientAppointmentCreateRequest,
    PatientAppointmentItem,
    PatientAppointmentUpdateRequest,
    PatientCampItem,
    PatientCampRegisterRequest,
    PatientHealthHistoryResponse,
    PatientMedicalRecordItem,
    PatientOverviewResponse,
    PatientPrescriptionItem,
    PatientProfileResponse,
    PatientProfileUpdateRequest,
    PatientRegistrationItem,
)
from app.schemas.prescription import PrescriptionVersionItem
from app.services.audit_service import record_audit  # noqa: F401
from app.services.checkin_service import get_or_issue_patient_pass
from app.services.clinical_service import (
    download_clinical_document_for_patient,
    get_patient_medical_timeline_for_patient,
    list_clinical_documents_for_patient,
    list_medical_record_versions_for_patient,
    list_patient_follow_ups,
    list_patient_vitals_for_patient,
    update_patient_follow_up,
)
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.patient_service import (
    book_patient_appointment,
    build_patient_profile_response,
    cancel_patient_registration,
    get_available_camp_slots,
    get_patient_camp_detail,
    get_patient_health_history,
    get_patient_medical_record_owned,
    get_patient_overview,
    get_patient_prescription_owned,
    list_discoverable_camps,
    list_patient_appointments,
    list_patient_medical_records,
    list_patient_registrations,
    register_patient_for_camp,
    update_patient_appointment,
    update_patient_profile,
)
from app.services.prescription_service import (
    list_patient_prescriptions_filtered,
    list_prescription_versions_for_patient,
    render_printable_prescription_html,
)

router = APIRouter(
    prefix="/patient",
    tags=["Patient Portal"],
    dependencies=[
        Depends(require_roles(UserRole.PATIENT)),
        Depends(require_active_user),
    ],
)


@router.get("/overview", response_model=PatientOverviewResponse)
async def patient_overview(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientOverviewResponse:
    """Return authenticated patient's real KPI overview."""
    return await get_patient_overview(db, patient)


@router.get("/camps", response_model=PaginatedResponse[PatientCampItem])
async def patient_discover_camps(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    service: str = Query(default="", max_length=80),
    date_from: str = Query(default="", max_length=20),
    available_only: bool = False,
    sort_by: Literal["date", "availability"] = "date",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=9, ge=1, le=50),
) -> PaginatedResponse[PatientCampItem]:
    """Discover eligible upcoming/ongoing health camps with filters."""
    return await list_discoverable_camps(
        db,
        patient.id,
        is_demo=patient.is_demo,
        search=search,
        service=service,
        date_from=date_from,
        available_only=available_only,
        sort_by=sort_by,
        page=page,
        page_size=page_size,
    )


@router.get("/camps/{camp_id}", response_model=PatientCampItem)
async def patient_camp_detail(
    camp_id: UUID,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientCampItem:
    """Get detailed information for a specific health camp."""
    return await get_patient_camp_detail(
        db, camp_id, patient.id, is_demo=patient.is_demo
    )


@router.post(
    "/camps/{camp_id}/register",
    response_model=PatientRegistrationItem,
    status_code=status.HTTP_201_CREATED,
)
async def patient_register_camp(
    camp_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: PatientCampRegisterRequest | None = None,
) -> PatientRegistrationItem:
    """Register authenticated patient for a camp."""
    ip = request.client.host if request.client else None
    return await register_patient_for_camp(
        db, camp_id, patient, payload.notes if payload else None, ip
    )


@router.get("/camps/{camp_id}/slots", response_model=list[AvailableSlotItem])
async def patient_camp_slots(
    camp_id: UUID,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AvailableSlotItem]:
    """List available 30-minute verified doctor slots for a camp."""
    return await get_available_camp_slots(db, camp_id)


@router.get("/registrations", response_model=list[PatientRegistrationItem])
async def patient_registrations(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PatientRegistrationItem]:
    """List authenticated patient's camp registrations."""
    return await list_patient_registrations(db, patient.id)


@router.post(
    "/registrations/{registration_id}/pass",
    response_model=PatientDigitalPassResponse,
)
async def patient_generate_digital_pass(
    registration_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    payload: PatientPassRequest | None = None,
) -> PatientDigitalPassResponse:
    """Issue or regenerate the patient's digital QR health camp pass."""
    ip = request.client.host if request.client else None
    return await get_or_issue_patient_pass(
        db,
        registration_id=registration_id,
        patient=patient,
        regenerate=payload.regenerate if payload else False,
        ip_address=ip,
    )


@router.get(
    "/registrations/{registration_id}/pass",
    response_model=PatientDigitalPassResponse,
)
async def patient_get_digital_pass(
    registration_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientDigitalPassResponse:
    """Retrieve the owned patient's Digital Health Camp Pass with live queue status."""
    ip = request.client.host if request.client else None
    return await get_or_issue_patient_pass(
        db,
        registration_id=registration_id,
        patient=patient,
        regenerate=False,
        ip_address=ip,
    )


@router.post(
    "/registrations/{registration_id}/cancel",
    response_model=PatientRegistrationItem,
)
async def patient_cancel_registration(
    registration_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientRegistrationItem:
    """Cancel authenticated patient's camp registration when permitted."""
    ip = request.client.host if request.client else None
    return await cancel_patient_registration(db, registration_id, patient, ip)


@router.get("/appointments", response_model=list[PatientAppointmentItem])
async def patient_appointments(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: AppointmentStatus | None = None,
) -> list[PatientAppointmentItem]:
    """List authenticated patient's appointments."""
    return await list_patient_appointments(db, patient.id, status_filter)


@router.post(
    "/appointments",
    response_model=PatientAppointmentItem,
    status_code=status.HTTP_201_CREATED,
)
async def patient_book_appointment(
    payload: PatientAppointmentCreateRequest,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientAppointmentItem:
    """Book a verified doctor appointment slot without double-booking."""
    ip = request.client.host if request.client else None
    return await book_patient_appointment(db, patient, payload, ip)


@router.patch(
    "/appointments/{appointment_id}",
    response_model=PatientAppointmentItem,
)
async def patient_modify_appointment(
    appointment_id: UUID,
    payload: PatientAppointmentUpdateRequest,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientAppointmentItem:
    """Cancel or reschedule an upcoming appointment owned by the patient."""
    ip = request.client.host if request.client else None
    return await update_patient_appointment(db, appointment_id, patient, payload, ip)


@router.get("/medical-records", response_model=list[PatientMedicalRecordItem])
async def patient_medical_records(
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
) -> list[PatientMedicalRecordItem]:
    """List decrypted medical records owned strictly by the authenticated patient."""
    ip = request.client.host if request.client else None
    return await list_patient_medical_records(db, patient, search=search, ip_address=ip)


@router.get(
    "/medical-records/{record_id}",
    response_model=PatientMedicalRecordItem,
)
async def patient_medical_record_detail(
    record_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientMedicalRecordItem:
    """Retrieve a single medical record with strict ownership enforcement."""
    ip = request.client.host if request.client else None
    return await get_patient_medical_record_owned(db, record_id, patient, ip)


@router.get("/medical-records/{record_id}/download")
async def patient_download_medical_record(
    record_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Download a safe clinical summary document for the authenticated patient."""
    ip = request.client.host if request.client else None
    rec = await get_patient_medical_record_owned(db, record_id, patient, ip)
    lines = [
        "PULSECAMP HEALTH — PATIENT CLINICAL RECORD SUMMARY",
        f"Title: {rec.title}",
        f"Type: {rec.record_type}",
        f"Recorded: {rec.recorded_at.isoformat()}",
        f"Physician: {rec.doctor_name or 'Recorded Clinician'}",
        f"Camp: {rec.camp_title or 'Community Health Camp'}",
        "",
        "Summary:",
        rec.summary,
    ]
    if rec.observations:
        lines.extend(["", "Observations:", rec.observations])
    if rec.diagnosis:
        lines.extend(["", "Recorded Diagnosis:", rec.diagnosis])
    if rec.follow_up_instructions:
        lines.extend(["", "Follow-Up Instructions:", rec.follow_up_instructions])

    content = "\n".join(lines)
    filename = sanitize_content_disposition_filename(f"medical-record-{str(rec.id)[:8]}.txt")
    return Response(
        content=content,
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/prescriptions", response_model=list[PatientPrescriptionItem])
async def patient_prescriptions(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: PrescriptionStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[PatientPrescriptionItem]:
    """List read-only non-DRAFT clinician-issued prescriptions for the patient."""
    return await list_patient_prescriptions_filtered(
        db,
        patient,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
    )


@router.get(
    "/prescriptions/{prescription_id}",
    response_model=PatientPrescriptionItem,
)
async def patient_prescription_detail(
    prescription_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientPrescriptionItem:
    """Retrieve a single non-DRAFT prescription with strict ownership check."""
    ip = request.client.host if request.client else None
    return await get_patient_prescription_owned(db, prescription_id, patient, ip)


@router.get(
    "/prescriptions/{prescription_id}/versions",
    response_model=list[PrescriptionVersionItem],
)
async def patient_prescription_versions_route(
    prescription_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PrescriptionVersionItem]:
    """Retrieve immutable version snapshots for a prescription owned by the patient."""
    ip = request.client.host if request.client else None
    return await list_prescription_versions_for_patient(db, patient, prescription_id, ip)


@router.get("/prescriptions/{prescription_id}/download")
async def patient_download_prescription(
    prescription_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    format: Literal["text", "html"] = "text",
) -> Response:
    """Download clean printable A4 HTML or text summary for an owned prescription."""
    ip = request.client.host if request.client else None
    rx = await get_patient_prescription_owned(db, prescription_id, patient, ip)
    await record_audit(
        db,
        action="PATIENT_PRESCRIPTION_DOWNLOADED",
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=patient.id,
        actor_role=patient.role.value,
        ip_address=ip,
        detail=f"format={format}",
    )
    await db.commit()

    if format == "html":
        profile_code = (
            patient.patient_profile.patient_code
            if getattr(patient, "patient_profile", None)
            else f"SCH-PAT-{str(patient.id)[:8].upper()}"
        )
        html_doc = render_printable_prescription_html(
            prescription_code=rx.prescription_code,
            status_value=rx.status.value,
            version_number=rx.version_number,
            issued_at=rx.issued_at,
            expires_at=rx.expires_at,
            doctor_name=rx.doctor_name,
            doctor_specialization=rx.doctor_specialization,
            doctor_license_masked=rx.doctor_license_masked,
            patient_name=patient.full_name,
            patient_code=profile_code,
            camp_title=rx.camp_title,
            general_instructions=rx.general_instructions,
            cancellation_reason=rx.cancellation_reason,
            amendment_reason=rx.amendment_reason,
            items=[m.model_dump() for m in rx.items],
        )
        safe_html = sanitize_content_disposition_filename(rx.prescription_code + ".html")
        return Response(
            content=html_doc,
            media_type="text/html; charset=utf-8",
            headers={"Content-Disposition": f'inline; filename="{safe_html}"'},
        )

    lines = [
        "PULSECAMP HEALTH — CLINICIAN PRESCRIPTION RECORD",
        f"Prescription Code: {rx.prescription_code} [{rx.status.value} · v{rx.version_number}]",
        f"Issued: {rx.issued_at.isoformat()}",
        f"Prescribing Doctor: {rx.doctor_name or 'Attending Physician'}",
        f"Health Camp: {rx.camp_title or 'Community Health Camp'}",
        "",
        "Medications:",
    ]
    for idx, item in enumerate(rx.items, start=1):
        strength_txt = f" ({item.strength})" if item.strength else ""
        qty_txt = f" | Qty: {item.quantity}" if item.quantity else ""
        lines.append(
            f"{idx}. {item.medication_name}{strength_txt} | {item.dosage} | "
            f"{item.frequency} | {item.duration_days} days | Route: {item.route or 'Oral'}"
            f"{qty_txt}"
        )
        if item.instructions:
            lines.append(f"   Instructions: {item.instructions}")
    if rx.general_instructions:
        lines.extend(["", "General Instructions:", rx.general_instructions])
    if rx.cancellation_reason:
        lines.extend(["", f"CANCELLED: {rx.cancellation_reason}"])
    elif rx.amendment_reason:
        lines.extend(["", f"AMENDED REASON: {rx.amendment_reason}"])

    content = "\n".join(lines)
    safe_txt = sanitize_content_disposition_filename(rx.prescription_code + ".txt")
    return Response(
        content=content,
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_txt}"'},
    )


@router.get("/history", response_model=PatientHealthHistoryResponse)
async def patient_health_history(
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientHealthHistoryResponse:
    """Retrieve patient's clinician consultations, past camps, and upcoming follow-ups."""
    ip = request.client.host if request.client else None
    return await get_patient_health_history(db, patient, ip)


@router.get("/profile", response_model=PatientProfileResponse)
async def patient_get_profile(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientProfileResponse:
    """Fetch authenticated patient's profile."""
    return await build_patient_profile_response(db, patient)


@router.put("/profile", response_model=PatientProfileResponse)
async def patient_put_profile(
    payload: PatientProfileUpdateRequest,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PatientProfileResponse:
    """Update permitted personal profile fields for the authenticated patient."""
    ip = request.client.host if request.client else None
    return await update_patient_profile(db, patient, payload, ip)


@router.get("/notifications", response_model=NotificationListResponse)
async def patient_notifications(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    """Fetch notifications belonging strictly to the authenticated patient."""
    return await list_notifications(db, user_id=patient.id, category=category)


@router.patch("/notifications/{notification_id}/read", response_model=MessageResponse)
async def patient_read_notification(
    notification_id: UUID,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark one patient notification as read."""
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=patient.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.post("/notifications/read-all", response_model=MessageResponse)
async def patient_read_all_notifications(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark all unread notifications as read for the authenticated patient."""
    count = await mark_all_notifications_read(db, user_id=patient.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.get("/medical-history", response_model=PatientMedicalTimelineResponse)
async def patient_medical_timeline_route(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
    category: str = Query(default="", max_length=40),
    date_from: date | None = None,
    date_to: date | None = None,
) -> PatientMedicalTimelineResponse:
    """Return longitudinal health history timeline owned by the authenticated patient."""
    return await get_patient_medical_timeline_for_patient(
        db,
        patient,
        camp_id=camp_id,
        category=category,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/vitals", response_model=list[VitalSignMeasurementItem])
async def patient_vitals_history_route(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[VitalSignMeasurementItem]:
    """Return recorded vital signs timeline owned strictly by the patient."""
    return await list_patient_vitals_for_patient(db, patient)


@router.get(
    "/medical-records/{record_id}/versions",
    response_model=list[MedicalRecordVersionItem],
)
async def patient_medical_record_versions_route(
    record_id: UUID,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[MedicalRecordVersionItem]:
    """Return version history snapshots for a medical record owned by the patient."""
    return await list_medical_record_versions_for_patient(db, patient, record_id)


@router.get("/documents", response_model=list[ClinicalDocumentItem])
async def patient_documents_list_route(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[ClinicalDocumentItem]:
    """List encrypted clinical documents belonging to the authenticated patient."""
    return await list_clinical_documents_for_patient(db, patient)


@router.get("/documents/{document_id}/download")
async def patient_download_document_route(
    document_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Decrypt and download a clinical document strictly owned by the patient."""
    ip = request.client.host if request.client else None
    raw_bytes, mime_type, filename = await download_clinical_document_for_patient(
        db, patient, document_id, ip
    )
    safe_name = sanitize_content_disposition_filename(filename, "clinical-document")
    return Response(
        content=raw_bytes,
        media_type=mime_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@router.get("/follow-ups", response_model=list[FollowUpItem])
async def patient_follow_ups_route(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[FollowUpItem]:
    """List clinical follow-up instructions belonging to the patient."""
    return await list_patient_follow_ups(db, patient)


@router.patch("/follow-ups/{follow_up_id}", response_model=FollowUpItem)
async def patient_update_follow_up_route(
    follow_up_id: UUID,
    payload: FollowUpUpdateRequest,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FollowUpItem:
    """Link an explicitly booked appointment or update follow-up status."""
    ip = request.client.host if request.client else None
    return await update_patient_follow_up(db, patient, follow_up_id, payload, ip)
