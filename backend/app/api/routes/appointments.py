"""Unified Step 14 API routes for Intelligent Scheduling, Booking, Waitlist, & Lifecycle."""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_roles
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.common import MessageResponse
from app.schemas.scheduling import (
    AppointmentCancelRequest,
    AppointmentCreateRequest,
    AppointmentLifecycleUpdateRequest,
    AppointmentRescheduleRequest,
    DoctorAvailabilityBundleResponse,
    ScheduledAppointmentDetailResponse,
    ScheduledAppointmentItem,
    SlotGenerationResponse,
    WaitlistEntryItem,
    WaitlistJoinRequest,
)
from app.services.scheduling_service import (
    accept_waitlist_offer,
    book_scheduled_appointment,
    cancel_scheduled_appointment,
    get_appointment_detail,
    get_doctor_availability_bundle,
    join_waitlist,
    list_patient_waitlist,
    list_scoped_appointments,
    query_available_slots,
    remove_waitlist_entry,
    reschedule_scheduled_appointment,
    transition_appointment_lifecycle,
)

router = APIRouter(
    prefix="/appointments",
    tags=["Advanced Appointment Scheduling"],
    dependencies=[Depends(require_active_user)],
)


@router.get("/availability", response_model=DoctorAvailabilityBundleResponse)
async def get_public_doctor_availability(
    doctor_user_id: UUID,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DoctorAvailabilityBundleResponse:
    """View configured weekly rules & exceptions for a doctor."""
    return await get_doctor_availability_bundle(
        db,
        doctor_user_id,
        public_only=True,
        is_demo=current_user.is_demo,
    )


@router.get("/slots", response_model=SlotGenerationResponse)
async def list_generated_slots(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
    doctor_user_id: UUID | None = None,
    target_date: date | None = None,
    fallback_legacy: bool = False,
) -> SlotGenerationResponse:
    """Compute real unbooked appointment slots & deterministic recommendations."""
    return await query_available_slots(
        db,
        camp_id=camp_id,
        doctor_user_id=doctor_user_id,
        target_date=target_date,
        allow_legacy_fallback=fallback_legacy,
        is_demo=current_user.is_demo,
    )


@router.post(
    "",
    response_model=ScheduledAppointmentItem,
    status_code=status.HTTP_201_CREATED,
)
async def create_scheduled_appointment_route(
    payload: AppointmentCreateRequest,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ScheduledAppointmentItem:
    """Atomically book an exclusive verified doctor time slot."""
    ip = request.client.host if request.client else None
    return await book_scheduled_appointment(
        db, patient=patient, payload=payload, ip_address=ip
    )


@router.get("", response_model=list[ScheduledAppointmentItem])
async def list_appointments_route(
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    camp_id: UUID | None = None,
) -> list[ScheduledAppointmentItem]:
    """List appointments strictly scoped by caller role."""
    return await list_scoped_appointments(db, current_user, camp_id=camp_id)


@router.get("/waitlist", response_model=list[WaitlistEntryItem])
async def list_waitlist_route(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[WaitlistEntryItem]:
    """List current patient's active and historical waitlist entries."""
    return await list_patient_waitlist(db, patient.id)


@router.post(
    "/waitlist",
    response_model=WaitlistEntryItem,
    status_code=status.HTTP_201_CREATED,
)
async def join_waitlist_route(
    payload: WaitlistJoinRequest,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> WaitlistEntryItem:
    """Join controlled appointment waitlist without duplicate active entries."""
    return await join_waitlist(db, patient=patient, payload=payload)


@router.delete("/waitlist/{waitlist_id}", response_model=MessageResponse)
async def leave_waitlist_route(
    waitlist_id: UUID,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessageResponse:
    """Remove self from appointment waitlist."""
    await remove_waitlist_entry(db, patient=patient, waitlist_id=waitlist_id)
    return MessageResponse(message="Removed from waitlist.")


@router.post(
    "/waitlist/{waitlist_id}/accept",
    response_model=ScheduledAppointmentItem,
)
async def accept_waitlist_offer_route(
    waitlist_id: UUID,
    request: Request,
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ScheduledAppointmentItem:
    """Manually confirm a pending waitlist slot offer."""
    ip = request.client.host if request.client else None
    return await accept_waitlist_offer(
        db, patient=patient, waitlist_id=waitlist_id, ip_address=ip
    )


@router.get("/{appointment_id}", response_model=ScheduledAppointmentDetailResponse)
async def get_appointment_detail_route(
    appointment_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ScheduledAppointmentDetailResponse:
    """Fetch single appointment detail & immutable history enforcing IDOR."""
    ip = request.client.host if request.client else None
    return await get_appointment_detail(db, current_user, appointment_id, ip)


@router.patch("/{appointment_id}/cancel", response_model=ScheduledAppointmentItem)
async def cancel_appointment_route(
    appointment_id: UUID,
    payload: AppointmentCancelRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ScheduledAppointmentItem:
    """Cancel an appointment preserving history & notifying waitlisted patients."""
    ip = request.client.host if request.client else None
    return await cancel_scheduled_appointment(
        db,
        user=current_user,
        appointment_id=appointment_id,
        payload=payload,
        ip_address=ip,
    )


@router.post("/{appointment_id}/reschedule", response_model=ScheduledAppointmentItem)
async def reschedule_appointment_route(
    appointment_id: UUID,
    payload: AppointmentRescheduleRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ScheduledAppointmentItem:
    """Reschedule atomically into another open verified slot."""
    ip = request.client.host if request.client else None
    return await reschedule_scheduled_appointment(
        db,
        user=current_user,
        appointment_id=appointment_id,
        payload=payload,
        ip_address=ip,
    )


@router.patch("/{appointment_id}/status", response_model=ScheduledAppointmentItem)
async def transition_appointment_status_route(
    appointment_id: UUID,
    payload: AppointmentLifecycleUpdateRequest,
    request: Request,
    current_user: Annotated[User, Depends(require_active_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    notify_patient: bool = Query(default=True),  # noqa: ARG001
) -> ScheduledAppointmentItem:
    """Staff progression across CONFIRMED/CHECKED_IN/IN_PROGRESS/COMPLETED/NO_SHOW."""
    ip = request.client.host if request.client else None
    return await transition_appointment_lifecycle(
        db,
        staff=current_user,
        appointment_id=appointment_id,
        payload=payload,
        ip_address=ip,
    )
