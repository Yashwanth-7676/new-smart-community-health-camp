"""API routes for Step 13 QR Check-In Scanner, Manual Fallback, Queue & Audit."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.checkin import (
    AttendanceCorrectionRequest,
    CampCheckinOverviewResponse,
    CampCheckinScanResponse,
    CampCheckinValidationRequest,
    CampCheckinValidationResponse,
    CheckinAuditItem,
    CheckinCampChoiceItem,
    CheckinRecordItem,
    ManualCheckinCommitRequest,
    ManualLookupRequest,
    ManualLookupResponse,
    QueueUpdateRequest,
)
from app.services.checkin_service import (
    commit_manual_checkin,
    correct_checkin_attendance,
    get_camp_checkin_overview,
    list_authorized_checkin_camps,
    list_camp_checkin_audits,
    list_camp_checkin_records,
    manual_lookup_registration,
    scan_qr_checkin,
    update_patient_queue_status,
    validate_qr_pass_for_staff,
)

router = APIRouter(
    prefix="/camp-checkin",
    tags=["QR Digital Check-In"],
    dependencies=[Depends(require_active_user)],
)


@router.get("/camps", response_model=list[CheckinCampChoiceItem])
async def list_staff_checkin_camps(
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CheckinCampChoiceItem]:
    """List health camps authorized for staff check-in operations."""
    ip = request.client.host if request.client else None
    return await list_authorized_checkin_camps(db, current_user, ip)


@router.post("/validate", response_model=CampCheckinValidationResponse)
async def validate_qr_token_route(
    payload: CampCheckinValidationRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampCheckinValidationResponse:
    """Validate a scanned QR pass against camp & security rules without checking in."""
    ip = request.client.host if request.client else None
    return await validate_qr_pass_for_staff(
        db,
        staff=current_user,
        camp_id=payload.camp_id,
        qr_token=payload.qr_token,
        ip_address=ip,
    )


@router.post("/scan", response_model=CampCheckinScanResponse)
async def scan_qr_checkin_route(
    payload: CampCheckinValidationRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampCheckinScanResponse:
    """Validate a QR pass and atomically check in the patient."""
    ip = request.client.host if request.client else None
    return await scan_qr_checkin(
        db,
        staff=current_user,
        camp_id=payload.camp_id,
        qr_token=payload.qr_token,
        ip_address=ip,
    )


@router.post("/manual-lookup", response_model=ManualLookupResponse)
async def manual_lookup_route(
    payload: ManualLookupRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ManualLookupResponse:
    """Scoped exact registration reference lookup when camera scanner is unavailable."""
    ip = request.client.host if request.client else None
    return await manual_lookup_registration(
        db,
        staff=current_user,
        camp_id=payload.camp_id,
        registration_code=payload.registration_code,
        ip_address=ip,
    )


@router.post("/manual-checkin", response_model=CampCheckinScanResponse)
async def manual_checkin_commit_route(
    payload: ManualCheckinCommitRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampCheckinScanResponse:
    """Atomically confirm manual check-in for an inspected camp registration."""
    ip = request.client.host if request.client else None
    return await commit_manual_checkin(
        db,
        staff=current_user,
        camp_id=payload.camp_id,
        registration_id=payload.registration_id,
        ip_address=ip,
    )


@router.get("/camps/{camp_id}/overview", response_model=CampCheckinOverviewResponse)
async def checkin_overview_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CampCheckinOverviewResponse:
    """Return real-time check-in counts, progress, arrivals, and staff activity."""
    ip = request.client.host if request.client else None
    return await get_camp_checkin_overview(
        db, staff=current_user, camp_id=camp_id, ip_address=ip
    )


@router.get("/camps/{camp_id}/records", response_model=list[CheckinRecordItem])
async def checkin_records_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: str = "",
    search: str = "",
    limit: int = Query(default=100, ge=1, le=250),
) -> list[CheckinRecordItem]:
    """List searchable, filterable check-in & queue records for authorized staff."""
    ip = request.client.host if request.client else None
    return await list_camp_checkin_records(
        db,
        staff=current_user,
        camp_id=camp_id,
        status_filter=status_filter,
        search=search,
        ip_address=ip,
        limit=limit,
    )


@router.patch(
    "/registrations/{registration_id}/queue",
    response_model=CheckinRecordItem,
)
async def update_queue_status_route(
    registration_id: UUID,
    payload: QueueUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CheckinRecordItem:
    """Transition operational queue status cleanly after patient check-in."""
    ip = request.client.host if request.client else None
    return await update_patient_queue_status(
        db,
        staff=current_user,
        registration_id=registration_id,
        payload=payload,
        ip_address=ip,
    )


@router.post("/records/{record_id}/correct", response_model=CheckinRecordItem)
async def correct_attendance_route(
    record_id: UUID,
    payload: AttendanceCorrectionRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CheckinRecordItem:
    """Admin/Organizer audited correction of a mistaken check-in event."""
    ip = request.client.host if request.client else None
    return await correct_checkin_attendance(
        db,
        staff=current_user,
        record_id=record_id,
        payload=payload,
        ip_address=ip,
    )


@router.get("/camps/{camp_id}/audits", response_model=list[CheckinAuditItem])
async def checkin_audits_route(
    camp_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CheckinAuditItem]:
    """Review immutable QR pass and check-in security audits."""
    ip = request.client.host if request.client else None
    return await list_camp_checkin_audits(
        db, staff=current_user, camp_id=camp_id, ip_address=ip
    )
