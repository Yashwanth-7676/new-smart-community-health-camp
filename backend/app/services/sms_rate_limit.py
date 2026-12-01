"""Database-backed token buckets for cross-process SMS rate enforcement."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.models.operations import SmsRateLimitBucket


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


async def _get_or_create_bucket(
    db: AsyncSession,
    *,
    key: str,
    capacity: int,
    now: datetime,
) -> SmsRateLimitBucket:
    bucket = (
        await db.execute(
            select(SmsRateLimitBucket)
            .where(SmsRateLimitBucket.bucket_key == key)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if bucket is not None:
        return bucket

    try:
        async with db.begin_nested():
            bucket = SmsRateLimitBucket(
                bucket_key=key,
                token_balance=float(capacity),
                updated_at=now,
            )
            db.add(bucket)
            await db.flush()
    except IntegrityError:
        pass

    return (
        await db.execute(
            select(SmsRateLimitBucket)
            .where(SmsRateLimitBucket.bucket_key == key)
            .with_for_update()
        )
    ).scalar_one()


async def consume_sms_rate_tokens(
    db: AsyncSession,
    *,
    user_id: UUID,
    provider_name: str,
    now: datetime | None = None,
    settings: Settings | None = None,
) -> datetime | None:
    """Consume both shared buckets or return the earliest safe retry time."""
    cfg = settings or get_settings()
    current = _as_utc(now or datetime.now(UTC))
    buckets = [
        (
            f"provider:{provider_name}",
            cfg.sms_provider_rate_limit,
            cfg.sms_rate_limit_window_seconds,
        ),
        (
            f"user:{user_id}",
            cfg.sms_user_rate_limit,
            cfg.sms_user_rate_limit_window_seconds,
        ),
    ]
    computed: list[tuple[SmsRateLimitBucket, float, int, int]] = []
    for key, capacity, window_seconds in buckets:
        bucket = await _get_or_create_bucket(
            db,
            key=key,
            capacity=capacity,
            now=current,
        )
        elapsed = max(0.0, (current - _as_utc(bucket.updated_at)).total_seconds())
        refill_rate = capacity / window_seconds
        balance = min(
            float(capacity),
            bucket.token_balance + elapsed * refill_rate,
        )
        computed.append((bucket, balance, capacity, window_seconds))

    retry_times: list[datetime] = []
    for _, balance, capacity, window_seconds in computed:
        if balance < 1:
            retry_after = (1 - balance) * window_seconds / capacity
            retry_times.append(current + timedelta(seconds=retry_after))
    if retry_times:
        return max(retry_times)

    for bucket, balance, _, _ in computed:
        bucket.token_balance = balance - 1
        bucket.updated_at = current
    await db.flush()
    return None
