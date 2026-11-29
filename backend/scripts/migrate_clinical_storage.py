"""Migrate encrypted clinical documents from local disk to configured S3/MinIO/R2."""

import argparse
import asyncio
from pathlib import Path

from sqlalchemy import select

from app.core.config import get_settings
from app.db.session import AsyncSessionLocal
from app.models.medical_record import ClinicalDocument
from app.services.storage_service import LocalDiskStorageAdapter, S3CompatibleStorageAdapter


async def migrate_local_to_s3(*, dry_run: bool = False, delete_local: bool = False) -> int:
    """Copy local encrypted `.enc` clinical documents to S3-compatible storage."""
    settings = get_settings()
    raw_dir = Path(settings.clinical_storage_dir)
    if not raw_dir.is_absolute():
        raw_dir = Path(__file__).resolve().parents[1] / raw_dir

    local_adapter = LocalDiskStorageAdapter(raw_dir)
    s3_adapter = S3CompatibleStorageAdapter(
        endpoint_url=settings.s3_endpoint_url,
        bucket_name=settings.s3_bucket_name,
        access_key=settings.s3_access_key,
        secret_key=settings.s3_secret_key,
        region=settings.s3_region,
        key_prefix=settings.s3_key_prefix,
    )

    if not dry_run:
        await s3_adapter.ensure_bucket_exists()

    migrated = 0
    skipped = 0
    missing = 0

    async with AsyncSessionLocal() as db:
        keys = (await db.execute(select(ClinicalDocument.storage_key))).scalars().all()

    for storage_key in keys:
        local_bytes = await local_adapter.get_bytes(storage_key)
        if local_bytes is None:
            if await s3_adapter.exists(storage_key):
                skipped += 1
            else:
                missing += 1
            continue

        if dry_run:
            migrated += 1
            continue

        if not await s3_adapter.exists(storage_key):
            await s3_adapter.put_bytes(storage_key, local_bytes)
        remote_bytes = await s3_adapter.get_bytes(storage_key)
        if remote_bytes != local_bytes:
            raise RuntimeError(f"Checksum/byte mismatch migrating {storage_key}")
        if delete_local:
            await local_adapter.delete(storage_key)
        migrated += 1

    print(
        f"Migration complete (dry_run={dry_run}): "
        f"migrated={migrated}, already_remote={skipped}, missing={missing}"
    )
    return migrated


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Migrate local encrypted clinical documents to S3/MinIO/R2."
    )
    parser.add_argument("--dry-run", action="store_true", help="Report files without uploading.")
    parser.add_argument(
        "--delete-local",
        action="store_true",
        help="Delete local .enc file after verifying S3 upload.",
    )
    args = parser.parse_args()
    asyncio.run(migrate_local_to_s3(dry_run=args.dry_run, delete_local=args.delete_local))


if __name__ == "__main__":
    main()
