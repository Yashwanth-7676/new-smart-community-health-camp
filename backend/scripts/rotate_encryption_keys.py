"""Batch re-encryption script for rotating AES-256-GCM field & document keys."""

import argparse
import asyncio

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import (
    decrypt_bytes,
    decrypt_field,
    decrypt_field_b64,
    encrypt_bytes,
    encrypt_field,
    encrypt_field_b64,
    needs_reencryption,
)
from app.db.session import AsyncSessionLocal
from app.models.ai_assistant import AIMessage
from app.models.medical_record import (
    ClinicalDocument,
    Consultation,
    MedicalRecord,
    MedicalRecordVersion,
    Prescription,
)
from app.models.operations import CampDigitalPass
from app.models.user import User
from app.services.storage_service import get_clinical_storage_backend

_ENCRYPTED_MODEL_FIELDS: tuple[tuple[type, tuple[str, ...]], ...] = (
    (User, ("phone_encrypted",)),
    (CampDigitalPass, ("encrypted_qr_payload",)),
    (
        Consultation,
        (
            "history_of_present_illness_encrypted",
            "medical_history_encrypted",
            "allergies_summary_encrypted",
            "objective_findings_encrypted",
            "examination_notes_encrypted",
            "assessment_notes_encrypted",
            "diagnosis_encrypted",
            "treatment_plan_encrypted",
            "follow_up_instructions_encrypted",
        ),
    ),
    (
        MedicalRecord,
        (
            "summary_encrypted",
            "objective_findings_encrypted",
            "diagnosis_encrypted",
            "details_encrypted",
        ),
    ),
    (
        MedicalRecordVersion,
        (
            "summary_encrypted",
            "diagnosis_encrypted",
            "details_encrypted",
        ),
    ),
    (ClinicalDocument, ("notes_encrypted",)),
    (Prescription, ("clinical_notes_encrypted",)),
    (AIMessage, ("content_encrypted",)),
)


async def rotate_database_fields(
    db: AsyncSession,
    *,
    batch_size: int = 100,
    dry_run: bool = False,
) -> tuple[int, int]:
    """Re-encrypt all DB ciphertext columns not encrypted with the active key_id."""
    scanned = 0
    rotated = 0

    for model_cls, field_names in _ENCRYPTED_MODEL_FIELDS:
        offset = 0
        while True:
            rows = (
                (
                    await db.execute(
                        select(model_cls).order_by(model_cls.id).offset(offset).limit(batch_size)
                    )
                )
                .scalars()
                .all()
            )
            if not rows:
                break

            batch_updated = 0
            for row in rows:
                scanned += 1
                row_changed = False
                for col in field_names:
                    blob = getattr(row, col, None)
                    if needs_reencryption(blob):
                        if isinstance(blob, str):
                            plaintext = decrypt_field_b64(blob)
                            if not dry_run:
                                setattr(row, col, encrypt_field_b64(plaintext))
                        else:
                            plaintext = decrypt_field(blob)
                            if not dry_run:
                                setattr(row, col, encrypt_field(plaintext))
                        row_changed = True
                if row_changed:
                    rotated += 1
                    batch_updated += 1

            if batch_updated and not dry_run:
                await db.commit()
            offset += len(rows)

    return scanned, rotated


async def rotate_clinical_documents_storage(
    db: AsyncSession,
    *,
    batch_size: int = 50,
    dry_run: bool = False,
) -> tuple[int, int]:
    """Re-encrypt clinical document `.enc` blobs in active storage in batches."""
    storage = get_clinical_storage_backend()
    scanned = 0
    rotated = 0
    offset = 0

    while True:
        keys = (
            (
                await db.execute(
                    select(ClinicalDocument.storage_key)
                    .order_by(ClinicalDocument.id)
                    .offset(offset)
                    .limit(batch_size)
                )
            )
            .scalars()
            .all()
        )
        if not keys:
            break

        for storage_key in keys:
            scanned += 1
            blob = await storage.get_bytes(storage_key)
            if blob is not None and needs_reencryption(blob):
                plaintext = decrypt_bytes(blob)
                if not dry_run:
                    await storage.put_bytes(storage_key, encrypt_bytes(plaintext))
                rotated += 1
        offset += len(keys)

    return scanned, rotated


async def run_batch_rotation(*, batch_size: int = 100, dry_run: bool = False) -> None:
    """Execute full key-versioned batch rotation without logging keys or PHI."""
    active_key_id = get_settings().field_encryption_key_id
    async with AsyncSessionLocal() as db:
        db_scanned, db_rotated = await rotate_database_fields(
            db, batch_size=batch_size, dry_run=dry_run
        )
        doc_scanned, doc_rotated = await rotate_clinical_documents_storage(
            db, batch_size=min(batch_size, 50), dry_run=dry_run
        )
    print(
        f"Key rotation complete (target_key_id={active_key_id}, dry_run={dry_run}): "
        f"db_rows={db_rotated}/{db_scanned}, storage_docs={doc_rotated}/{doc_scanned}"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch-rotate AES-256-GCM encryption keys.")
    parser.add_argument("--batch-size", type=int, default=100)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    asyncio.run(run_batch_rotation(batch_size=args.batch_size, dry_run=args.dry_run))


if __name__ == "__main__":
    main()
