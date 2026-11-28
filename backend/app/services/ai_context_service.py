"""Authorized minimal-context retrieval, camp grounding, and document inspection for AI."""

import json
import re
from dataclasses import dataclass, field
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_assistant import AIConversationMode
from app.models.medical_record import (
    ClinicalDocument,
    DocumentAccessAction,
    DocumentAccessAudit,
    FollowUpRecord,
    FollowUpStatus,
    Prescription,
)
from app.models.operations import AppointmentStatus, CampLocation, CampStatus, HealthCamp
from app.models.user import User, UserRole
from app.schemas.ai_assistant import AIReferenceLink
from app.services.ai_safety import wrap_untrusted_text
from app.services.audit_service import record_audit
from app.services.clinical_service import download_clinical_document_for_patient
from app.services.patient_service import (
    list_discoverable_camps,
    list_patient_appointments,
    list_patient_registrations,
)

ROLE_ALLOWED_MODES: dict[UserRole, list[AIConversationMode]] = {
    UserRole.PATIENT: [
        AIConversationMode.GENERAL,
        AIConversationMode.CAMP_DISCOVERY,
        AIConversationMode.CONSULTATION_PREP,
        AIConversationMode.DOCUMENT_EXPLAIN,
    ],
    UserRole.DOCTOR: [
        AIConversationMode.GENERAL,
        AIConversationMode.CONSULTATION_PREP,
        AIConversationMode.ROLE_GUIDANCE,
    ],
    UserRole.ORGANIZER: [
        AIConversationMode.GENERAL,
        AIConversationMode.CAMP_DISCOVERY,
        AIConversationMode.ROLE_GUIDANCE,
    ],
    UserRole.VOLUNTEER: [
        AIConversationMode.GENERAL,
        AIConversationMode.CAMP_DISCOVERY,
        AIConversationMode.ROLE_GUIDANCE,
    ],
    UserRole.ADMIN: [
        AIConversationMode.GENERAL,
        AIConversationMode.CAMP_DISCOVERY,
        AIConversationMode.ROLE_GUIDANCE,
    ],
}

ROLE_CAPABILITY_PROMPTS: dict[UserRole, str] = {
    UserRole.PATIENT: (
        "Authorized role: PATIENT. Assist with general health information, camp discovery, "
        "appointment navigation, consultation preparation, medical terminology, and plain-language "
        "explanations of the patient's own permitted medical documents. Never diagnose, prescribe, "
        "alter medication doses, or invent missing test results."
    ),
    UserRole.DOCTOR: (
        "Authorized role: DOCTOR. Assist strictly with general medical reference concepts, "
        "documentation organization checklists, and non-clinical platform workflow support. "
        "Never make clinical diagnoses, issue autonomous prescriptions, or claim access to "
        "unauthorized patient files."
    ),
    UserRole.ORGANIZER: (
        "Authorized role: ORGANIZER. Assist strictly with camp operations guidance, doctor/"
        "volunteer assignment workflows, patient registration oversight, QR check-in workflows, "
        "and operational reporting. Do not provide personal clinical advice or access PHI."
    ),
    UserRole.VOLUNTEER: (
        "Authorized role: VOLUNTEER. Assist strictly with shift assignment instructions, QR "
        "check-in desk steps, registration assistance workflows, and camp navigation. Never access "
        "or interpret private patient clinical records."
    ),
    UserRole.ADMIN: (
        "Authorized role: ADMIN. Assist with platform administration guidance, "
        "approval workflows, camp lifecycle oversight, notifications, and audit "
        "governance. Never expose secrets or PHI."
    ),
}


@dataclass
class GroundedContextBundle:
    """Minimal server-retrieved context passed to prompt builder or fallback synthesizer."""

    context_summary: str
    references: list[AIReferenceLink] = field(default_factory=list)
    document_unreadable: bool = False
    document_meta_line: str | None = None
    camps_lines: list[str] = field(default_factory=list)
    personal_lines: list[str] = field(default_factory=list)


def get_allowed_modes_for_role(role: UserRole) -> list[AIConversationMode]:
    """Return allowed AI context modes enforced for this role."""
    return ROLE_ALLOWED_MODES.get(role, [AIConversationMode.GENERAL])


def _extract_readable_document_text(raw_bytes: bytes, mime_type: str) -> tuple[str | None, bool]:
    """Extract bounded readable text without fabricating missing or binary content."""
    lowered = mime_type.lower()
    if lowered.startswith("text/") or lowered in {"application/json", "application/xml"}:
        decoded = raw_bytes.decode("utf-8", errors="replace").strip()
        if not decoded:
            return None, True
        return decoded[:1400], False

    if lowered == "application/pdf":
        # Lightweight printable text heuristic from simple uncompressed PDFs only
        ascii_runs = re.findall(rb"[A-Za-z0-9][A-Za-z0-9\s\.,:%/\-\(\)]{10,}", raw_bytes)
        filtered = [
            r.decode("latin-1", errors="ignore").strip()
            for r in ascii_runs
            if b"endobj" not in r and b"stream" not in r and b"/Type" not in r
        ]
        joined = "\n".join(filtered)[:1200].strip()
        if len(joined) >= 24:
            return joined, False
        return None, True

    return None, True


async def gather_authorized_context(
    db: AsyncSession,
    user: User,
    *,
    mode: AIConversationMode,
    include_personal_context: bool,
    document_id: UUID | None,
    requested_patient_id: UUID | None,
    camp_search: str | None,
    user_message: str,
    ip_address: str | None,
) -> GroundedContextBundle:
    """Fetch strictly minimal, owner-validated context for the authenticated user."""
    if requested_patient_id is not None and requested_patient_id != user.id:
        await record_audit(
            db,
            action="AI_PATIENT_CONTEXT_IDOR_BLOCKED",
            resource_type="ai_patient_context",
            resource_id=str(requested_patient_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Attempted cross-patient context retrieval via AI request.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are only permitted to request personal context for your own account.",
        )

    if mode not in get_allowed_modes_for_role(user.role):
        await record_audit(
            db,
            action="AI_ROLE_MODE_DENIED",
            resource_type="ai_assistant",
            resource_id=mode.value,
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Requested AI mode not permitted for role.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Mode {mode.value} is not permitted for role {user.role.value}.",
        )

    if document_id is not None and user.role != UserRole.PATIENT:
        doc_exists = (
            await db.execute(select(ClinicalDocument).where(ClinicalDocument.id == document_id))
        ).scalar_one_or_none()
        if doc_exists is not None:
            db.add(
                DocumentAccessAudit(
                    document_id=doc_exists.id,
                    actor_user_id=user.id,
                    action=DocumentAccessAction.DENIED,
                    ip_address=ip_address,
                    detail="Non-patient AI document explanation blocked.",
                )
            )
        await record_audit(
            db,
            action="AI_DOCUMENT_ROLE_BLOCKED",
            resource_type="clinical_document",
            resource_id=str(document_id),
            outcome="DENIED",
            actor_id=user.id,
            actor_role=user.role.value,
            ip_address=ip_address,
            detail="Staff accounts cannot explain patient clinical documents through patient AI.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Document explanation assistant is restricted to authorized patient owners.",
        )

    bundle = GroundedContextBundle(context_summary="")
    lower_msg = user_message.lower()
    wants_camps = mode == AIConversationMode.CAMP_DISCOVERY or any(
        k in lower_msg
        for k in ("camp", "upcoming", "register", "near", "location", "available", "spots")
    )

    if user.role == UserRole.PATIENT:
        if wants_camps:
            camps_page = await list_discoverable_camps(
                db,
                user.id,
                search=(camp_search or "").strip(),
                page=1,
                page_size=5,
            )
            for camp in camps_page.items:
                spots = camp.remaining_spots
                line = (
                    f"- {camp.title} ({camp.status.value}) at {camp.location_name}, {camp.city} "
                    f"on {camp.start_datetime.strftime('%Y-%m-%d %H:%M UTC')} — "
                    f"{spots} spots remaining (capacity {camp.max_capacity})"
                )
                bundle.camps_lines.append(line)
                bundle.references.append(
                    AIReferenceLink(
                        label=f"View Camp: {camp.title}",
                        url=f"/dashboard/patient/camps/{camp.id}",
                        source_type="camp",
                    )
                )
            if not camps_page.items:
                bundle.camps_lines.append(
                    "- No upcoming or ongoing discoverable camps found right now."
                )
                bundle.references.append(
                    AIReferenceLink(
                        label="Browse Health Camps",
                        url="/dashboard/patient/camps",
                        source_type="navigation",
                    )
                )

        if include_personal_context:
            regs = await list_patient_registrations(db, user.id)
            active_regs = [r for r in regs if r.status.value == "REGISTERED"][:3]
            for r in active_regs:
                bundle.personal_lines.append(
                    f"- Registered camp: {r.camp_title} "
                    f"({r.registration_code}, status {r.status.value})"
                )
            if active_regs:
                bundle.references.append(
                    AIReferenceLink(
                        label="My Registrations & QR Pass",
                        url="/dashboard/patient/passes",
                        source_type="registration",
                    )
                )

            appts = await list_patient_appointments(db, user.id, AppointmentStatus.UPCOMING)
            for a in appts[:3]:
                doc_label = a.doctor_name or "Assigned Clinician"
                bundle.personal_lines.append(
                    f"- Upcoming appointment: {a.camp_title} with {doc_label} "
                    f"at {a.slot_start.strftime('%Y-%m-%d %H:%M UTC')}"
                )
            if appts:
                bundle.references.append(
                    AIReferenceLink(
                        label="My Appointments",
                        url="/dashboard/patient/appointments",
                        source_type="appointment",
                    )
                )

            rx_rows = (
                (
                    await db.execute(
                        select(Prescription)
                        .where(Prescription.patient_user_id == user.id)
                        .order_by(desc(Prescription.issued_at))
                        .limit(3)
                    )
                )
                .scalars()
                .all()
            )
            if rx_rows:
                summary_rx = ", ".join(f"{r.prescription_code} ({r.status.value})" for r in rx_rows)
                bundle.personal_lines.append(
                    f"- Prescription statuses (non-advisory): {summary_rx}"
                )
                bundle.references.append(
                    AIReferenceLink(
                        label="My Prescriptions",
                        url="/dashboard/patient/prescriptions",
                        source_type="prescription",
                    )
                )

            fups = (
                (
                    await db.execute(
                        select(FollowUpRecord)
                        .where(
                            FollowUpRecord.patient_user_id == user.id,
                            FollowUpRecord.status.in_(
                                [FollowUpStatus.PENDING, FollowUpStatus.SCHEDULED]
                            ),
                        )
                        .order_by(FollowUpRecord.follow_up_date.asc())
                        .limit(2)
                    )
                )
                .scalars()
                .all()
            )
            for fu in fups:
                bundle.personal_lines.append(
                    f"- Follow-up scheduled/pending ({fu.follow_up_reference}) on "
                    f"{fu.follow_up_date.isoformat()}"
                )

            docs = (
                (
                    await db.execute(
                        select(ClinicalDocument)
                        .where(ClinicalDocument.patient_user_id == user.id)
                        .order_by(desc(ClinicalDocument.created_at))
                        .limit(3)
                    )
                )
                .scalars()
                .all()
            )
            if docs and document_id is None:
                doc_names = ", ".join(f"{d.title} ({d.document_reference})" for d in docs)
                bundle.personal_lines.append(
                    f"- Uploaded medical documents visible to you: {doc_names}"
                )
                bundle.references.append(
                    AIReferenceLink(
                        label="Medical Records & Documents",
                        url="/dashboard/patient/records",
                        source_type="medical_record",
                    )
                )

        if document_id is not None:
            doc_row = (
                await db.execute(select(ClinicalDocument).where(ClinicalDocument.id == document_id))
            ).scalar_one_or_none()
            if doc_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Medical document not found.",
                )
            # Reuses existing patient document ownership check + Download audit + decrypt_bytes
            plaintext_bytes, mime_type, filename = await download_clinical_document_for_patient(
                db, user, document_id, ip_address
            )
            bundle.document_meta_line = (
                f"Document Metadata: {doc_row.title} ({doc_row.document_reference}), "
                f"category={doc_row.category.value}, file={filename}, mime={mime_type}"
            )
            extracted, unreadable = _extract_readable_document_text(plaintext_bytes, mime_type)
            bundle.document_unreadable = unreadable
            bundle.references.append(
                AIReferenceLink(
                    label=f"Open Medical Records ({doc_row.document_reference})",
                    url="/dashboard/patient/records",
                    source_type="document",
                )
            )
            if extracted:
                bundle.personal_lines.append(
                    f"{bundle.document_meta_line}\n"
                    + wrap_untrusted_text("UNTRUSTED_DOCUMENT_TEXT", extracted)
                )
            else:
                bundle.personal_lines.append(
                    f"{bundle.document_meta_line}\n"
                    "Document extraction note: Binary/scanned document content could "
                    "not be reliably extracted as plain text. Do not invent values or findings."
                )
    else:
        # Staff / operational camp grounding without patient PHI
        if wants_camps:
            rows = (
                await db.execute(
                    select(HealthCamp, CampLocation)
                    .join(CampLocation, CampLocation.id == HealthCamp.location_id)
                    .where(HealthCamp.status.in_([CampStatus.UPCOMING, CampStatus.ONGOING]))
                    .order_by(HealthCamp.start_datetime.asc())
                    .limit(5)
                )
            ).all()
            for camp, loc in rows:
                bundle.camps_lines.append(
                    f"- {camp.title} ({camp.status.value}) at {loc.name}, {loc.city} "
                    f"on {camp.start_datetime.strftime('%Y-%m-%d %H:%M UTC')} "
                    f"(capacity {camp.max_capacity})"
                )
        role_home = f"/dashboard/{user.role.value.lower()}"
        bundle.references.append(
            AIReferenceLink(
                label=f"{user.role.value.title()} Workspace",
                url=role_home,
                source_type="navigation",
            )
        )

    parts = [ROLE_CAPABILITY_PROMPTS[user.role]]
    if bundle.camps_lines:
        parts.append(
            "Verified Health Camp Data (live backend query):\n" + "\n".join(bundle.camps_lines)
        )
    if bundle.personal_lines:
        parts.append(
            "Authorized Personal Summary Data (for this user only):\n"
            + "\n".join(bundle.personal_lines)
        )
    bundle.context_summary = "\n\n".join(parts)

    # Deduplicate references by (label, url)
    seen_refs: set[tuple[str, str]] = set()
    unique_refs: list[AIReferenceLink] = []
    for ref in bundle.references:
        key = (ref.label, ref.url)
        if key not in seen_refs:
            seen_refs.add(key)
            unique_refs.append(ref)
    bundle.references = unique_refs
    return bundle


def serialize_references_json(refs: list[AIReferenceLink]) -> str | None:
    """Serialize verified platform reference links safely."""
    if not refs:
        return None
    return json.dumps([r.model_dump() for r in refs])


def parse_references_json(raw: str | None) -> list[AIReferenceLink]:
    """Deserialize saved reference links safely."""
    if not raw:
        return []
    try:
        items = json.loads(raw)
        return [AIReferenceLink(**item) for item in items]
    except Exception:
        return []
