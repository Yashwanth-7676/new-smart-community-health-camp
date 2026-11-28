"""Authenticated Doctor Portal API routes with verified RBAC & IDOR isolation."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_verified_doctor
from app.core.security import sanitize_content_disposition_filename
from app.db.session import get_db
from app.models.medical_record import (
    ClinicalDocumentCategory,
    ConsultationStatus,
    FollowUpStatus,
    PrescriptionStatus,
)
from app.models.operations import AppointmentStatus, NotificationCategory
from app.models.user import User
from app.schemas.admin import NotificationListResponse, PaginatedResponse
from app.schemas.clinical import (
    ClinicalDocumentItem,
    ConsultationClinicalDraftRequest,
    ConsultationCompleteRequest,
    FollowUpCreateRequest,
    FollowUpItem,
    FollowUpUpdateRequest,
    MedicalRecordVersionItem,
    PaginatedMedicalRecordsResponse,
    PatientMedicalTimelineResponse,
    StructuredConsultationDetail,
    VitalSignMeasurementItem,
    VitalSignsCreateRequest,
)
from app.schemas.common import MessageResponse
from app.schemas.doctor import (
    DoctorAppointmentItem,
    DoctorAppointmentUpdateRequest,
    DoctorAvailabilitySlotCreateRequest,
    DoctorAvailabilitySlotItem,
    DoctorAvailabilitySlotUpdateRequest,
    DoctorCampDetailResponse,
    DoctorCampSummary,
    DoctorConsultationCreateRequest,
    DoctorConsultationItem,
    DoctorConsultationUpdateRequest,
    DoctorMedicalRecordAmendRequest,
    DoctorMedicalRecordCreateRequest,
    DoctorMedicalRecordItem,
    DoctorOverviewResponse,
    DoctorPatientSummary,
    DoctorPatientWorkspaceResponse,
    DoctorPrescriptionCreateRequest,
    DoctorPrescriptionItem,
    DoctorProfileResponse,
    DoctorProfileUpdateRequest,
)
from app.schemas.prescription import (
    PrescriptionAmendRequest,
    PrescriptionCancelRequest,
    PrescriptionDraftUpdateRequest,
    PrescriptionVersionItem,
)
from app.schemas.scheduling import (
    DoctorAvailabilityExceptionCreate,
    DoctorAvailabilityExceptionItem,
    DoctorScheduleCalendarResponse,
    DoctorWeeklyAvailabilityCreate,
    DoctorWeeklyAvailabilityItem,
)
from app.services.clinical_service import (
    build_structured_consultation_detail,
    complete_structured_consultation,
    create_follow_up,
    download_clinical_document_for_doctor,
    get_patient_medical_timeline_for_doctor,
    list_clinical_documents_for_doctor,
    list_doctor_follow_ups,
    list_medical_record_versions_for_doctor,
    list_patient_vitals_for_doctor,
    read_upload_bounded,
    record_vitals_for_doctor,
    save_consultation_draft,
    search_doctor_medical_records,
    start_structured_consultation,
    update_doctor_follow_up,
    upload_clinical_document,
)
from app.services.doctor_service import (
    amend_doctor_medical_record,
    build_doctor_profile_response,
    create_doctor_availability,
    create_doctor_consultation,
    create_doctor_medical_record,
    create_doctor_prescription,
    delete_doctor_availability,
    get_doctor_appointment_detail,
    get_doctor_camp_detail,
    get_doctor_consultation_detail,
    get_doctor_medical_record_owned,
    get_doctor_overview,
    get_doctor_patient_workspace,
    get_doctor_prescription_owned,
    list_doctor_appointments,
    list_doctor_availability,
    list_doctor_camps,
    list_doctor_consultations,
    list_doctor_medical_records,
    list_doctor_patients,
    update_doctor_appointment,
    update_doctor_availability,
    update_doctor_consultation,
    update_doctor_profile,
)
from app.services.notification_service import (
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
)
from app.services.prescription_service import (
    amend_prescription,
    cancel_prescription,
    issue_draft_prescription,
    list_doctor_patient_medication_history,
    list_doctor_prescriptions_filtered,
    list_prescription_versions_for_doctor,
    render_printable_prescription_html,
    update_draft_prescription,
)
from app.services.scheduling_service import (
    create_availability_exception,
    create_weekly_availability,
    delete_availability_exception,
    delete_weekly_availability,
    get_doctor_availability_bundle,
    get_doctor_calendar_schedule,
)

_DEFAULT_UPLOAD = File(...)

router = APIRouter(
    prefix="/doctor",
    tags=["Doctor Clinical Workspace"],
    dependencies=[Depends(require_verified_doctor)],
)


@router.get("/overview", response_model=DoctorOverviewResponse)
async def doctor_overview(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorOverviewResponse:
    """Return authenticated verified doctor's real clinical KPIs and daily overview."""
    return await get_doctor_overview(db, doctor)


@router.get("/appointments", response_model=PaginatedResponse[DoctorAppointmentItem])
async def doctor_appointments(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    status_filter: AppointmentStatus | None = None,
    date_filter: date | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
) -> PaginatedResponse[DoctorAppointmentItem]:
    """List appointments strictly assigned to this verified doctor."""
    return await list_doctor_appointments(
        db,
        doctor,
        search=search,
        status_filter=status_filter,
        date_filter=date_filter,
        page=page,
        page_size=page_size,
    )


@router.get("/appointments/{appointment_id}", response_model=DoctorAppointmentItem)
async def doctor_appointment_detail(
    appointment_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAppointmentItem:
    """Retrieve single assigned appointment detail (denies unassigned access)."""
    ip = request.client.host if request.client else None
    return await get_doctor_appointment_detail(db, doctor, appointment_id, ip)


@router.patch("/appointments/{appointment_id}", response_model=DoctorAppointmentItem)
async def doctor_update_appointment(
    appointment_id: UUID,
    payload: DoctorAppointmentUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAppointmentItem:
    """Record attendance, start consultation, reschedule, or cancel assigned appointment."""
    ip = request.client.host if request.client else None
    return await update_doctor_appointment(db, doctor, appointment_id, payload, ip)


@router.get("/patients", response_model=list[DoctorPatientSummary])
async def doctor_patients(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
) -> list[DoctorPatientSummary]:
    """Directory of patients authorized through doctor's appointments or assigned camps."""
    return await list_doctor_patients(db, doctor, search)


@router.get("/patients/{patient_id}", response_model=DoctorPatientWorkspaceResponse)
async def doctor_patient_workspace(
    patient_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPatientWorkspaceResponse:
    """Clinical patient workspace scoped strictly to authorized patients."""
    ip = request.client.host if request.client else None
    return await get_doctor_patient_workspace(db, doctor, patient_id, ip)


@router.get("/consultations", response_model=list[DoctorConsultationItem])
async def doctor_list_consultations(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: ConsultationStatus | None = None,
    patient_user_id: UUID | None = None,
) -> list[DoctorConsultationItem]:
    """List clinical consultations belonging to the authenticated doctor."""
    return await list_doctor_consultations(
        db,
        doctor,
        status_filter=status_filter,
        patient_user_id=patient_user_id,
    )


@router.post(
    "/consultations",
    response_model=DoctorConsultationItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_consultation(
    payload: DoctorConsultationCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorConsultationItem:
    """Start or schedule a consultation (requires explicit confirmation later to complete)."""
    ip = request.client.host if request.client else None
    return await create_doctor_consultation(db, doctor, payload, ip)


@router.get("/consultations/{consultation_id}", response_model=DoctorConsultationItem)
async def doctor_consultation_detail(
    consultation_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorConsultationItem:
    ip = request.client.host if request.client else None
    return await get_doctor_consultation_detail(db, doctor, consultation_id, ip)


@router.patch("/consultations/{consultation_id}", response_model=DoctorConsultationItem)
async def doctor_update_consultation(
    consultation_id: UUID,
    payload: DoctorConsultationUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorConsultationItem:
    """Save clinical notes or explicitly confirm completion of consultation."""
    ip = request.client.host if request.client else None
    return await update_doctor_consultation(db, doctor, consultation_id, payload, ip)


@router.get("/prescriptions", response_model=list[DoctorPrescriptionItem])
async def doctor_list_prescriptions(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    patient_user_id: UUID | None = None,
    status_filter: PrescriptionStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str = Query(default="", max_length=120),
) -> list[DoctorPrescriptionItem]:
    """List prescriptions authored by the authenticated verified doctor."""
    return await list_doctor_prescriptions_filtered(
        db,
        doctor,
        patient_user_id=patient_user_id,
        status_filter=status_filter,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )


@router.post(
    "/prescriptions",
    response_model=DoctorPrescriptionItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_issue_prescription(
    payload: DoctorPrescriptionCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Create a prescription draft or issue an immutable digital prescription."""
    ip = request.client.host if request.client else None
    return await create_doctor_prescription(db, doctor, payload, ip)


@router.get("/prescriptions/{prescription_id}", response_model=DoctorPrescriptionItem)
async def doctor_prescription_detail(
    prescription_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Retrieve a single clinician-owned prescription with status and warnings."""
    ip = request.client.host if request.client else None
    return await get_doctor_prescription_owned(db, doctor, prescription_id, ip)


@router.patch(
    "/prescriptions/{prescription_id}/draft",
    response_model=DoctorPrescriptionItem,
)
async def doctor_update_prescription_draft(
    prescription_id: UUID,
    payload: PrescriptionDraftUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Edit a DRAFT prescription strictly before clinical issuance."""
    ip = request.client.host if request.client else None
    return await update_draft_prescription(db, doctor, prescription_id, payload, ip)


@router.post(
    "/prescriptions/{prescription_id}/issue",
    response_model=DoctorPrescriptionItem,
)
async def doctor_finalize_prescription_draft(
    prescription_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Finalize and issue a clinician DRAFT prescription."""
    ip = request.client.host if request.client else None
    return await issue_draft_prescription(db, doctor, prescription_id, ip)


@router.post(
    "/prescriptions/{prescription_id}/amend",
    response_model=DoctorPrescriptionItem,
)
async def doctor_amend_prescription_route(
    prescription_id: UUID,
    payload: PrescriptionAmendRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Controlled author-only amendment preserving prior prescription versions."""
    ip = request.client.host if request.client else None
    return await amend_prescription(db, doctor, prescription_id, payload, ip)


@router.post(
    "/prescriptions/{prescription_id}/cancel",
    response_model=DoctorPrescriptionItem,
)
async def doctor_cancel_prescription_route(
    prescription_id: UUID,
    payload: PrescriptionCancelRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorPrescriptionItem:
    """Cancel a clinician prescription with mandatory clinical reason."""
    ip = request.client.host if request.client else None
    return await cancel_prescription(db, doctor, prescription_id, payload, ip)


@router.get(
    "/prescriptions/{prescription_id}/versions",
    response_model=list[PrescriptionVersionItem],
)
async def doctor_prescription_versions_route(
    prescription_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PrescriptionVersionItem]:
    """Return immutable revision history for an owned clinician prescription."""
    ip = request.client.host if request.client else None
    return await list_prescription_versions_for_doctor(db, doctor, prescription_id, ip)


@router.get(
    "/patients/{patient_id}/prescriptions",
    response_model=list[DoctorPrescriptionItem],
)
async def doctor_patient_prescriptions_history(
    patient_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: PrescriptionStatus | None = None,
) -> list[DoctorPrescriptionItem]:
    """Authorized clinician view of an eligible patient's longitudinal medications."""
    ip = request.client.host if request.client else None
    return await list_doctor_patient_medication_history(
        db, doctor, patient_id, ip, status_filter=status_filter
    )


@router.get("/prescriptions/{prescription_id}/download")
async def doctor_download_prescription(
    prescription_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    format: Literal["text", "html"] = "text",
) -> Response:
    """Download clean plain-text or printable A4 HTML prescription after verification."""
    ip = request.client.host if request.client else None
    rx = await get_doctor_prescription_owned(db, doctor, prescription_id, ip)
    if format == "html":
        html_doc = render_printable_prescription_html(
            prescription_code=rx.prescription_code,
            status_value=rx.status.value,
            version_number=rx.version_number,
            issued_at=rx.issued_at,
            expires_at=rx.expires_at,
            doctor_name=rx.doctor_name or doctor.full_name,
            doctor_specialization=None,
            doctor_license_masked=None,
            patient_name=rx.patient_name,
            patient_code=rx.patient_code,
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
        f"PRESCRIPTION {rx.prescription_code} [{rx.status.value} · v{rx.version_number}]",
        f"Patient: {rx.patient_name} ({rx.patient_code})",
        f"Issued By: Dr. {rx.doctor_name or doctor.full_name}",
        f"Camp: {rx.camp_title or 'N/A'}",
        f"Issued At: {rx.issued_at.isoformat()}",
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
    safe_txt = sanitize_content_disposition_filename(rx.prescription_code + ".txt")
    return Response(
        content="\n".join(lines),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_txt}"'},
    )


@router.get("/medical-records", response_model=list[DoctorMedicalRecordItem])
async def doctor_list_medical_records(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=120),
    patient_user_id: UUID | None = None,
) -> list[DoctorMedicalRecordItem]:
    """List encrypted patient medical records created by or assigned to this doctor."""
    return await list_doctor_medical_records(
        db, doctor, search=search, patient_user_id=patient_user_id
    )


@router.post(
    "/medical-records",
    response_model=DoctorMedicalRecordItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_medical_record(
    payload: DoctorMedicalRecordCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorMedicalRecordItem:
    """Create AES-256-GCM encrypted clinical medical record for an authorized patient."""
    ip = request.client.host if request.client else None
    return await create_doctor_medical_record(db, doctor, payload, ip)


@router.patch("/medical-records/{record_id}", response_model=DoctorMedicalRecordItem)
async def doctor_amend_medical_record(
    record_id: UUID,
    payload: DoctorMedicalRecordAmendRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorMedicalRecordItem:
    """Explicit author-only amendment of a medical record with logged reason."""
    ip = request.client.host if request.client else None
    return await amend_doctor_medical_record(db, doctor, record_id, payload, ip)


@router.get("/medical-records/{record_id}/download")
async def doctor_download_medical_record(
    record_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Download decrypted clinical record summary for the authoring doctor."""
    ip = request.client.host if request.client else None
    rec = await get_doctor_medical_record_owned(db, doctor, record_id, ip)
    lines = [
        f"CLINICAL RECORD: {rec.title}",
        f"Patient: {rec.patient_name} ({rec.patient_code})",
        f"Type: {rec.record_type}",
        f"Author: Dr. {rec.doctor_name or doctor.full_name}",
        f"Camp: {rec.camp_title or 'N/A'}",
        f"Recorded At: {rec.recorded_at.isoformat()}",
        "",
        "Summary:",
        rec.summary,
    ]
    if rec.observations:
        lines.extend(["", "Clinical Observations:", rec.observations])
    if rec.diagnosis:
        lines.extend(["", "Diagnosis:", rec.diagnosis])
    if rec.follow_up_instructions:
        lines.extend(["", "Follow-Up Instructions:", rec.follow_up_instructions])
    filename = sanitize_content_disposition_filename(
        rec.document_name or f"clinical-record-{str(rec.id)[:8]}.txt",
        f"clinical-record-{str(rec.id)[:8]}.txt",
    )
    return Response(
        content="\n".join(lines),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/camps", response_model=list[DoctorCampSummary])
async def doctor_camps(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[DoctorCampSummary]:
    """List health camps assigned to the authenticated doctor."""
    return await list_doctor_camps(db, doctor)


@router.get("/camps/{camp_id}", response_model=DoctorCampDetailResponse)
async def doctor_camp_detail(
    camp_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorCampDetailResponse:
    """Retrieve assigned camp roster, registrations, volunteers, and doctor schedule."""
    ip = request.client.host if request.client else None
    return await get_doctor_camp_detail(db, doctor, camp_id, ip)


@router.get("/availability", response_model=list[DoctorAvailabilitySlotItem])
async def doctor_list_availability(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[DoctorAvailabilitySlotItem]:
    """List configured clinical availability slots with booking utilization."""
    return await list_doctor_availability(db, doctor)


@router.post(
    "/availability",
    response_model=DoctorAvailabilitySlotItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_availability(
    payload: DoctorAvailabilitySlotCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAvailabilitySlotItem:
    """Create a non-overlapping availability window."""
    ip = request.client.host if request.client else None
    return await create_doctor_availability(db, doctor, payload, ip)


@router.patch("/availability/{slot_id}", response_model=DoctorAvailabilitySlotItem)
async def doctor_update_availability(
    slot_id: UUID,
    payload: DoctorAvailabilitySlotUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAvailabilitySlotItem:
    """Toggle or adjust capacity on an owned availability slot."""
    ip = request.client.host if request.client else None
    return await update_doctor_availability(db, doctor, slot_id, payload, ip)


@router.delete("/availability/{slot_id}", response_model=MessageResponse)
async def doctor_delete_availability(
    slot_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove an unbooked availability slot."""
    ip = request.client.host if request.client else None
    await delete_doctor_availability(db, doctor, slot_id, ip)
    return MessageResponse(message="Availability slot deleted.")


@router.get(
    "/availability/weekly", response_model=list[DoctorWeeklyAvailabilityItem]
)
async def doctor_list_weekly_availability(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[DoctorWeeklyAvailabilityItem]:
    """List verified doctor's recurring weekly working hours & breaks."""
    bundle = await get_doctor_availability_bundle(db, doctor.id)
    return bundle.weekly_rules


@router.post(
    "/availability/weekly",
    response_model=DoctorWeeklyAvailabilityItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_weekly_availability(
    payload: DoctorWeeklyAvailabilityCreate,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorWeeklyAvailabilityItem:
    """Configure non-overlapping weekly recurring hours & break windows."""
    ip = request.client.host if request.client else None
    return await create_weekly_availability(db, doctor, payload, ip)


@router.delete(
    "/availability/weekly/{rule_id}", response_model=MessageResponse
)
async def doctor_delete_weekly_availability(
    rule_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove owned weekly recurring availability rule."""
    ip = request.client.host if request.client else None
    await delete_weekly_availability(db, doctor, rule_id, ip)
    return MessageResponse(message="Weekly availability rule deleted.")


@router.get(
    "/availability/exceptions",
    response_model=list[DoctorAvailabilityExceptionItem],
)
async def doctor_list_availability_exceptions(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[DoctorAvailabilityExceptionItem]:
    """List date-specific leave, unavailable dates, breaks, or custom hours."""
    bundle = await get_doctor_availability_bundle(db, doctor.id)
    return bundle.exceptions


@router.post(
    "/availability/exceptions",
    response_model=DoctorAvailabilityExceptionItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_availability_exception(
    payload: DoctorAvailabilityExceptionCreate,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAvailabilityExceptionItem:
    """Record leave, unavailable date, break, or custom override hours."""
    ip = request.client.host if request.client else None
    return await create_availability_exception(db, doctor, payload, ip)


@router.delete(
    "/availability/exceptions/{exc_id}", response_model=MessageResponse
)
async def doctor_delete_availability_exception(
    exc_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove owned date exception rule."""
    ip = request.client.host if request.client else None
    await delete_availability_exception(db, doctor, exc_id, ip)
    return MessageResponse(message="Availability exception deleted.")


@router.get("/schedule", response_model=DoctorScheduleCalendarResponse)
async def doctor_calendar_schedule_route(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorScheduleCalendarResponse:
    """Doctor's unified daily/weekly/monthly schedule, availability & conflict alerts."""
    return await get_doctor_calendar_schedule(db, doctor)


@router.get("/notifications", response_model=NotificationListResponse)
async def doctor_notifications(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category: NotificationCategory | None = None,
) -> NotificationListResponse:
    """List notifications belonging strictly to the authenticated doctor."""
    return await list_notifications(db, user_id=doctor.id, category=category)


@router.post("/notifications/{notification_id}/read", response_model=MessageResponse)
async def doctor_mark_notification_read(
    notification_id: UUID,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark one doctor notification as read."""
    ok = await mark_notification_read(
        db, notification_id=notification_id, user_id=doctor.id
    )
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    return MessageResponse(message="Notification marked as read.")


@router.post("/notifications/read-all", response_model=MessageResponse)
async def doctor_mark_all_notifications_read(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Mark all doctor notifications as read."""
    count = await mark_all_notifications_read(db, user_id=doctor.id)
    return MessageResponse(message=f"Marked {count} notifications as read.")


@router.get("/profile", response_model=DoctorProfileResponse)
async def doctor_get_profile(
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorProfileResponse:
    """Fetch authenticated doctor's professional profile."""
    return await build_doctor_profile_response(db, doctor)


@router.patch("/profile", response_model=DoctorProfileResponse)
async def doctor_patch_profile(
    payload: DoctorProfileUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorProfileResponse:
    """Update permitted professional profile fields without altering verification status."""
    ip = request.client.host if request.client else None
    return await update_doctor_profile(db, doctor, payload, ip)


@router.get(
    "/consultations/{consultation_id}/workspace",
    response_model=StructuredConsultationDetail,
)
async def doctor_structured_consultation_workspace(
    consultation_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StructuredConsultationDetail:
    """Return full structured consultation workspace, vitals, records, and attachments."""
    ip = request.client.host if request.client else None
    return await build_structured_consultation_detail(db, doctor, consultation_id, ip)


@router.post(
    "/consultations/{consultation_id}/start",
    response_model=StructuredConsultationDetail,
)
async def doctor_start_structured_consultation(
    consultation_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StructuredConsultationDetail:
    """Transition an owned consultation cleanly into IN_PROGRESS."""
    ip = request.client.host if request.client else None
    return await start_structured_consultation(db, doctor, consultation_id, ip)


@router.patch(
    "/consultations/{consultation_id}/draft",
    response_model=StructuredConsultationDetail,
)
async def doctor_save_consultation_draft_route(
    consultation_id: UUID,
    payload: ConsultationClinicalDraftRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StructuredConsultationDetail:
    """Save encrypted structured clinical sections without premature finalization."""
    ip = request.client.host if request.client else None
    return await save_consultation_draft(db, doctor, consultation_id, payload, ip)


@router.post(
    "/consultations/{consultation_id}/complete",
    response_model=StructuredConsultationDetail,
)
async def doctor_complete_structured_consultation(
    consultation_id: UUID,
    payload: ConsultationCompleteRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> StructuredConsultationDetail:
    """Finalize consultation, link summary medical record v1, and schedule follow-up notice."""
    ip = request.client.host if request.client else None
    return await complete_structured_consultation(db, doctor, consultation_id, payload, ip)


@router.post(
    "/consultations/{consultation_id}/vitals",
    response_model=VitalSignMeasurementItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_record_consultation_vitals(
    consultation_id: UUID,
    payload: VitalSignsCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VitalSignMeasurementItem:
    """Record validated clinical vital signs for an owned consultation."""
    ip = request.client.host if request.client else None
    return await record_vitals_for_doctor(
        db, doctor, payload, ip, consultation_id=consultation_id
    )


@router.get(
    "/patients/{patient_id}/vitals",
    response_model=list[VitalSignMeasurementItem],
)
async def doctor_list_patient_vitals(
    patient_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    consultation_id: UUID | None = None,
) -> list[VitalSignMeasurementItem]:
    """Return recorded vital signs history for an authorized patient."""
    ip = request.client.host if request.client else None
    return await list_patient_vitals_for_doctor(
        db, doctor, patient_id, ip, consultation_id=consultation_id
    )


@router.post(
    "/patients/{patient_id}/vitals",
    response_model=VitalSignMeasurementItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_record_patient_vitals(
    patient_id: UUID,
    payload: VitalSignsCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> VitalSignMeasurementItem:
    """Record validated vital signs directly within an authorized patient workspace."""
    ip = request.client.host if request.client else None
    scoped = payload.model_copy(update={"patient_user_id": patient_id})
    return await record_vitals_for_doctor(db, doctor, scoped, ip)


@router.get(
    "/patients/{patient_id}/timeline",
    response_model=PatientMedicalTimelineResponse,
)
async def doctor_patient_medical_timeline(
    patient_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
    category: str = Query(default="", max_length=40),
    date_from: date | None = None,
    date_to: date | None = None,
) -> PatientMedicalTimelineResponse:
    """Return longitudinal medical history timeline strictly for an authorized patient."""
    ip = request.client.host if request.client else None
    return await get_patient_medical_timeline_for_doctor(
        db,
        doctor,
        patient_id,
        camp_id=camp_id,
        category=category,
        date_from=date_from,
        date_to=date_to,
        ip_address=ip,
    )


@router.get(
    "/medical-records/search",
    response_model=PaginatedMedicalRecordsResponse,
)
async def doctor_search_medical_records(
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    query: str = Query(default="", max_length=120),
    record_type: str = Query(default="", max_length=40),
    patient_user_id: UUID | None = None,
    camp_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=50),
) -> PaginatedMedicalRecordsResponse:
    """Authorized paginated search across medical records scoped to doctor's patients."""
    ip = request.client.host if request.client else None
    return await search_doctor_medical_records(
        db,
        doctor,
        query=query,
        record_type=record_type,
        patient_user_id=patient_user_id,
        camp_id=camp_id,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
        ip_address=ip,
    )


@router.get(
    "/medical-records/{record_id}/versions",
    response_model=list[MedicalRecordVersionItem],
)
async def doctor_medical_record_versions(
    record_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[MedicalRecordVersionItem]:
    """Return immutable revision snapshots for a medical record."""
    ip = request.client.host if request.client else None
    return await list_medical_record_versions_for_doctor(db, doctor, record_id, ip)


@router.post(
    "/medical-records/{record_id}/amend",
    response_model=DoctorMedicalRecordItem,
)
async def doctor_amend_medical_record_post(
    record_id: UUID,
    payload: DoctorMedicalRecordAmendRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorMedicalRecordItem:
    """Author-only versioned amendment preserving complete clinical history."""
    ip = request.client.host if request.client else None
    return await amend_doctor_medical_record(db, doctor, record_id, payload, ip)


@router.get("/documents", response_model=list[ClinicalDocumentItem])
async def doctor_list_documents(
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    patient_user_id: UUID | None = None,
    consultation_id: UUID | None = None,
) -> list[ClinicalDocumentItem]:
    """List encrypted clinical documents strictly for doctor's authorized patients."""
    ip = request.client.host if request.client else None
    return await list_clinical_documents_for_doctor(
        db,
        doctor,
        patient_user_id=patient_user_id,
        consultation_id=consultation_id,
        ip_address=ip,
    )


@router.post(
    "/documents",
    response_model=ClinicalDocumentItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_upload_document(
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    patient_user_id: Annotated[UUID, Form()],
    title: Annotated[str, Form()],
    category: Annotated[ClinicalDocumentCategory, Form()] = ClinicalDocumentCategory.OTHER,
    consultation_id: Annotated[UUID | None, Form()] = None,
    medical_record_id: Annotated[UUID | None, Form()] = None,
    camp_id: Annotated[UUID | None, Form()] = None,
    notes: Annotated[str | None, Form()] = None,
    file: UploadFile = _DEFAULT_UPLOAD,
) -> ClinicalDocumentItem:
    """Validate, encrypt, and securely store a medical document attachment."""
    ip = request.client.host if request.client else None
    raw_bytes = await read_upload_bounded(file)
    return await upload_clinical_document(
        db,
        doctor,
        patient_user_id=patient_user_id,
        title=title,
        category=category,
        filename=file.filename,
        content_type=file.content_type,
        raw_bytes=raw_bytes,
        consultation_id=consultation_id,
        medical_record_id=medical_record_id,
        camp_id=camp_id,
        notes=notes,
        ip_address=ip,
    )


@router.get("/documents/{document_id}/download")
async def doctor_download_document(
    document_id: UUID,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Response:
    """Decrypt and stream a clinical document after strict authorization & audit."""
    ip = request.client.host if request.client else None
    raw_bytes, mime_type, filename = await download_clinical_document_for_doctor(
        db, doctor, document_id, ip
    )
    safe_name = sanitize_content_disposition_filename(filename, "clinical-document")
    return Response(
        content=raw_bytes,
        media_type=mime_type,
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


@router.get("/follow-ups", response_model=list[FollowUpItem])
async def doctor_list_follow_ups(
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
    patient_user_id: UUID | None = None,
    status_filter: FollowUpStatus | None = None,
) -> list[FollowUpItem]:
    """List clinical follow-up recommendations scoped to authorized patients."""
    ip = request.client.host if request.client else None
    return await list_doctor_follow_ups(
        db,
        doctor,
        patient_user_id=patient_user_id,
        status_filter=status_filter,
        ip_address=ip,
    )


@router.post(
    "/follow-ups",
    response_model=FollowUpItem,
    status_code=status.HTTP_201_CREATED,
)
async def doctor_create_follow_up(
    payload: FollowUpCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FollowUpItem:
    """Create a structured clinical follow-up recommendation."""
    ip = request.client.host if request.client else None
    return await create_follow_up(db, doctor, payload, ip)


@router.patch("/follow-ups/{follow_up_id}", response_model=FollowUpItem)
async def doctor_update_follow_up(
    follow_up_id: UUID,
    payload: FollowUpUpdateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> FollowUpItem:
    """Update clinical follow-up state or dispatch a reminder notification."""
    ip = request.client.host if request.client else None
    return await update_doctor_follow_up(db, doctor, follow_up_id, payload, ip)
