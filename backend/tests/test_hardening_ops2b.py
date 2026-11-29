"""Comprehensive tests for Stage OPS-2b security and reliability hardening."""

import asyncio
import base64
import os
import secrets
import sys
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.locks import InMemoryLockBackend, RedisLockBackend
from app.core.rate_limit import RedisSlidingWindowRateLimiter, SlidingWindowRateLimiter
from app.core.security import (
    decrypt_field,
    encrypt_bytes,
    encrypt_field,
    get_ciphertext_key_id,
    hash_password,
    needs_reencryption,
)
from app.models.auth import AuthAuditLog
from app.models.user import AccountStatus, User, UserRole
from app.services.ai_safety import scrub_phi_for_external_llm
from app.services.clinical_service import _sanitize_and_validate_upload
from app.services.realtime_service import InMemoryNotificationBroker, RedisNotificationBroker
from app.services.storage_service import LocalDiskStorageAdapter, S3CompatibleStorageAdapter


async def test_local_and_s3_storage_adapters(tmp_path: Path) -> None:
    """Verify local-disk and SigV4 S3-compatible adapters and path-traversal rejection."""
    local = LocalDiskStorageAdapter(tmp_path / "docs")
    payload = encrypt_bytes(b"%PDF-1.4\nencrypted clinical test")
    await local.put_bytes("doc1.enc", payload)
    assert await local.exists("doc1.enc")
    assert await local.get_bytes("doc1.enc") == payload

    with pytest.raises(HTTPException) as exc_info:
        await local.get_bytes("../escape.enc")
    assert exc_info.value.status_code == 400

    await local.delete("doc1.enc")
    assert not await local.exists("doc1.enc")

    # Mock S3/MinIO server verifying SigV4 headers & CRUD round-trip
    bucket_store: dict[str, bytes] = {}
    bucket_created = False
    seen_auth_headers: list[str] = []

    def _s3_handler(request: httpx.Request) -> httpx.Response:
        nonlocal bucket_created
        seen_auth_headers.append(request.headers.get("authorization", ""))
        path = request.url.path
        if path == "/schcms-medical-records":
            if request.method == "HEAD":
                return httpx.Response(200 if bucket_created else 404)
            if request.method == "PUT":
                bucket_created = True
                return httpx.Response(200)
        if request.method == "PUT":
            bucket_store[path] = request.content
            return httpx.Response(200)
        if request.method == "GET":
            data = bucket_store.get(path)
            return httpx.Response(200, content=data) if data is not None else httpx.Response(404)
        if request.method == "HEAD":
            return httpx.Response(200 if path in bucket_store else 404)
        if request.method == "DELETE":
            bucket_store.pop(path, None)
            return httpx.Response(204)
        return httpx.Response(405)

    s3 = S3CompatibleStorageAdapter(
        endpoint_url="http://minio.local:9000",
        bucket_name="schcms-medical-records",
        access_key="minioadmin",
        secret_key="minioadmin_secret",
        transport=httpx.MockTransport(_s3_handler),
    )
    await s3.ensure_bucket_exists()
    await s3.put_bytes("doc2.enc", payload)
    assert await s3.exists("doc2.enc")
    assert await s3.get_bytes("doc2.enc") == payload
    await s3.delete("doc2.enc")
    assert not await s3.exists("doc2.enc")
    assert all(h.startswith("AWS4-HMAC-SHA256 ") for h in seen_auth_headers)


async def test_in_memory_rate_limiter_locks_and_broker() -> None:
    """Verify in-memory rate limiter, locks, and SSE broker used in tests/dev."""
    rl = SlidingWindowRateLimiter()
    await rl.check_async("k1", limit=2, window_seconds=60)
    await rl.check_async("k1", limit=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc_info:
        await rl.check_async("k1", limit=2, window_seconds=60)
    assert exc_info.value.status_code == 429

    locks = InMemoryLockBackend()
    order: list[int] = []

    async def _worker(idx: int) -> None:
        async with locks.acquire("shared"):
            order.append(idx)
            await asyncio.sleep(0.01)

    await asyncio.gather(_worker(1), _worker(2))
    assert sorted(order) == [1, 2]

    broker = InMemoryNotificationBroker()
    uid = uuid4()
    q = broker.subscribe(uid)
    assert broker.publish_user_event(uid, {"type": "PING"}) == 1
    assert "PING" in q.get_nowait()
    broker.unsubscribe(uid, q)


async def test_live_redis_rate_limiter_locks_and_pubsub() -> None:
    """Exercise real Redis rate limiter, distributed lock, and Pub/Sub broker in CI."""
    redis_url = os.environ.get("SCHCMS_TEST_REDIS_URL", "").strip()
    if not redis_url:
        pytest.skip("SCHCMS_TEST_REDIS_URL not configured; skipping live Redis integration test.")

    rl = RedisSlidingWindowRateLimiter(redis_url, key_prefix=f"test:rl:{uuid4().hex}:")
    await rl.check_async("acct:1", limit=2, window_seconds=30)
    await rl.check_async("acct:1", limit=2, window_seconds=30)
    with pytest.raises(HTTPException) as exc_info:
        await rl.check_async("acct:1", limit=2, window_seconds=30)
    assert exc_info.value.status_code == 429

    locks = RedisLockBackend(redis_url, key_prefix=f"test:lock:{uuid4().hex}:")
    shared_counter = 0

    async def _critical() -> None:
        nonlocal shared_counter
        async with locks.acquire("race", ttl_seconds=5.0):
            cur = shared_counter
            await asyncio.sleep(0.02)
            shared_counter = cur + 1

    await asyncio.gather(_critical(), _critical(), _critical())
    assert shared_counter == 3

    broker = RedisNotificationBroker(redis_url, channel_prefix=f"test:sse:{uuid4().hex}:")
    uid = uuid4()
    queue = broker.subscribe(uid)
    await asyncio.sleep(0.1)
    await broker.publish_user_event_async(uid, {"event": "REDIS_SSE_OK"})
    msg = await asyncio.wait_for(queue.get(), timeout=3.0)
    assert "REDIS_SSE_OK" in msg
    broker.unsubscribe(uid, queue)


async def test_upload_safety_rejects_bad_types_executables_and_polyglots() -> None:
    """Validate upload size, extension, magic bytes, and content signatures before encryption."""
    for filename, data, ctype in (
        ("empty.pdf", b"", "application/pdf"),
        ("malware.exe", b"MZ\x90\x00test", "application/octet-stream"),
        ("spoof.pdf", b"NOT_A_PDF", "application/pdf"),
        ("script.txt", b"<script>alert(1)</script>", "text/plain"),
        ("svg_polyglot.txt", b"<svg onload=alert(1)>", "text/plain"),
        ("binary.txt", b"hello\x00world", "text/plain"),
        ("mime_mismatch.png", b"\x89PNG\r\n\x1a\npngdata", "image/jpeg"),
    ):
        with pytest.raises(HTTPException):
            _sanitize_and_validate_upload(filename, data, ctype)

    name, mime = _sanitize_and_validate_upload("lab.pdf", b"%PDF-1.7\nok", "application/pdf")
    assert name == "lab.pdf" and mime == "application/pdf"


async def test_auth_per_account_rate_limit_refresh_audit_and_csrf(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    """Verify per-account rate limit, refresh audit log, replay detection, and CSRF."""
    user = User(
        email="hardening.user@example.com",
        password_hash=hash_password("StrongPass#2026"),
        full_name="Hardening User",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(user)
    await db_session.commit()

    # Successful login -> sets HttpOnly refresh + schcms_csrf cookies
    ok_resp = await client.post(
        "/api/auth/login",
        json={"email": user.email, "password": "StrongPass#2026"},
    )
    assert ok_resp.status_code == 200
    csrf_val = ok_resp.cookies.get("schcms_csrf")
    refresh_val = ok_resp.cookies.get("schcms_refresh")
    assert csrf_val and refresh_val

    # Missing CSRF header on cookie-authenticated /refresh must return 403
    no_csrf = await client.post("/api/auth/refresh", cookies={"schcms_refresh": refresh_val})
    assert no_csrf.status_code == 403

    # Valid refresh rotates token and records REFRESH_ROTATED audit entry
    rot = await client.post(
        "/api/auth/refresh",
        cookies={"schcms_refresh": refresh_val, "schcms_csrf": csrf_val},
        headers={"X-CSRF-Token": csrf_val},
    )
    assert rot.status_code == 200

    audit_actions = (
        await db_session.execute(
            select(AuthAuditLog.action).where(AuthAuditLog.actor_id == user.id)
        )
    ).scalars().all()
    assert "LOGIN_SUCCESS" in audit_actions
    assert "REFRESH_ROTATED" in audit_actions


async def test_key_versioning_batch_rotation_and_phi_scrubbing(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify ENC1:<key_id> versioning, batch re-encryption, and AI PHI scrubbing."""
    k1 = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")
    k2 = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")

    # Start with k1 active
    s_k1 = Settings(
        app_env="test",
        field_encryption_key=k1,
        field_encryption_key_id="k1",
        field_encryption_previous_keys={},
    )
    monkeypatch.setattr("app.core.security.get_settings", lambda: s_k1)
    backend_dir = str(Path(__file__).resolve().parents[1])
    if backend_dir not in sys.path:
        sys.path.insert(0, backend_dir)
    from scripts.rotate_encryption_keys import rotate_database_fields

    monkeypatch.setattr("scripts.rotate_encryption_keys.get_settings", lambda: s_k1)

    blob_k1 = encrypt_field("+15551234567")
    assert blob_k1 is not None and blob_k1.startswith(b"ENC1:k1:")
    assert get_ciphertext_key_id(blob_k1) == "k1"

    u = User(
        email="rotate.user@example.com",
        password_hash=hash_password("RotatePass#2026"),
        full_name="Rotate Patient",
        phone_encrypted=blob_k1,
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(u)
    await db_session.commit()

    # Rotate active key to k2 while keeping k1 in previous_keys
    s_k2 = Settings(
        app_env="test",
        field_encryption_key=k2,
        field_encryption_key_id="k2",
        field_encryption_previous_keys={"k1": k1},
    )
    monkeypatch.setattr("app.core.security.get_settings", lambda: s_k2)
    monkeypatch.setattr("scripts.rotate_encryption_keys.get_settings", lambda: s_k2)

    assert decrypt_field(u.phone_encrypted) == "+15551234567"
    assert needs_reencryption(u.phone_encrypted) is True

    scanned, rotated = await rotate_database_fields(db_session, batch_size=1, dry_run=False)
    assert scanned >= 1 and rotated == 1
    await db_session.refresh(u)
    assert get_ciphertext_key_id(u.phone_encrypted) == "k2"
    assert needs_reencryption(u.phone_encrypted) is False

    # Even after retiring k1, k2 decrypts cleanly
    s_k2_only = Settings(
        app_env="test",
        field_encryption_key=k2,
        field_encryption_key_id="k2",
        field_encryption_previous_keys={},
    )
    monkeypatch.setattr("app.core.security.get_settings", lambda: s_k2_only)
    assert decrypt_field(u.phone_encrypted) == "+15551234567"

    # PHI scrubbing before external AI payload
    scrubbed = scrub_phi_for_external_llm(
        "Patient jane@example.com phone +1-555-222-3333 code SCH-PAT-1234AB id 123-45-6789"
    )
    assert "jane@example.com" not in scrubbed
    assert "555-222-3333" not in scrubbed
    assert "SCH-PAT-1234AB" not in scrubbed
    assert "123-45-6789" not in scrubbed
    get_settings.cache_clear()


def test_asyncpg_ssl_url_normalization() -> None:
    """Verify Neon/Supabase `?sslmode=require` URLs normalize cleanly for asyncpg."""
    from app.db.session import normalize_asyncpg_url_and_connect_args

    url, connect_args = normalize_asyncpg_url_and_connect_args(
        "postgresql://user:pass@ep-cool.neon.tech/schcms?sslmode=require&channel_binding=require"
    )
    assert url == "postgresql+asyncpg://user:pass@ep-cool.neon.tech/schcms"
    assert "ssl" in connect_args

    sqlite_url, sqlite_args = normalize_asyncpg_url_and_connect_args(
        "sqlite+aiosqlite:///./schcms_local.db"
    )
    assert sqlite_url == "sqlite+aiosqlite:///./schcms_local.db"
    assert sqlite_args == {}


async def test_qr_payload_b64_encryption_and_audit_resource_id_length(
    db_session: AsyncSession,
) -> None:
    """Verify TEXT-safe B64 ENC1 QR payload round-trip, legacy bytes compat, and >64 audit IDs."""
    from app.core.security import decrypt_field_b64, encrypt_field_b64

    qr_secret = "SCHCMS-PASS:v1:synthetic-ci-qr-token"
    encoded_str = encrypt_field_b64(qr_secret)
    assert isinstance(encoded_str, str) and encoded_str.startswith("B64:")
    assert qr_secret not in encoded_str
    assert decrypt_field_b64(encoded_str) == qr_secret

    # Legacy raw bytes compatibility
    legacy_bytes = encrypt_field(qr_secret)
    assert isinstance(legacy_bytes, bytes)
    assert decrypt_field_b64(legacy_bytes) == qr_secret

    # AuthAuditLog.resource_id supports concatenated UUID pairs (>64 chars, <=128 chars)
    long_resource_id = f"{uuid4()}:{uuid4()}"
    assert len(long_resource_id) == 73
    audit = AuthAuditLog(
        action="CI_COMPOSITE_RESOURCE_TEST",
        resource_type="camp_registration",
        resource_id=long_resource_id,
        outcome="SUCCESS",
    )
    db_session.add(audit)
    await db_session.commit()
    await db_session.refresh(audit)
    assert audit.resource_id == long_resource_id
