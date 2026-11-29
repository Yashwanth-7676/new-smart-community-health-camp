"""Pluggable object storage interface with local-disk and S3/MinIO/R2 adapters."""

import asyncio
import hashlib
import hmac
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol
from urllib.parse import quote, urlsplit

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings, get_settings


class DocumentStorageBackend(Protocol):
    """Storage interface for encrypted clinical document payloads."""

    async def put_bytes(
        self,
        storage_key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
    ) -> None:
        """Persist encrypted bytes under `storage_key`."""

    async def get_bytes(self, storage_key: str) -> bytes | None:
        """Fetch encrypted bytes for `storage_key`, or None when absent."""

    async def exists(self, storage_key: str) -> bool:
        """Return True if `storage_key` exists in the backend."""

    async def delete(self, storage_key: str) -> None:
        """Remove `storage_key` if present."""


def validate_storage_key(storage_key: str) -> str:
    """Ensure storage key is a safe flat identifier without path traversal."""
    cleaned = storage_key.strip()
    if (
        not cleaned
        or "/" in cleaned
        or "\\" in cleaned
        or ".." in cleaned
        or any(ord(ch) < 32 for ch in cleaned)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid document storage key.",
        )
    return cleaned


class LocalDiskStorageAdapter:
    """Stores encrypted clinical documents on local private filesystem."""

    def __init__(self, root_dir: Path) -> None:
        self.root_dir = root_dir.resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def resolve_path(self, storage_key: str) -> Path:
        safe_key = validate_storage_key(storage_key)
        candidate = (self.root_dir / safe_key).resolve()
        if self.root_dir not in candidate.parents:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsafe document storage path rejected.",
            )
        return candidate

    async def put_bytes(
        self,
        storage_key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
    ) -> None:
        _ = content_type
        target = self.resolve_path(storage_key)

        def _write() -> None:
            target.write_bytes(data)

        await asyncio.to_thread(_write)

    async def get_bytes(self, storage_key: str) -> bytes | None:
        target = self.resolve_path(storage_key)

        def _read() -> bytes | None:
            if not target.exists():
                return None
            return target.read_bytes()

        return await asyncio.to_thread(_read)

    async def exists(self, storage_key: str) -> bool:
        target = self.resolve_path(storage_key)
        return await asyncio.to_thread(target.exists)

    async def delete(self, storage_key: str) -> None:
        target = self.resolve_path(storage_key)

        def _unlink() -> None:
            if target.exists():
                target.unlink()

        await asyncio.to_thread(_unlink)


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


def _sigv4_headers(
    *,
    method: str,
    url: str,
    access_key: str,
    secret_key: str,
    region: str,
    payload: bytes,
    content_type: str | None = None,
) -> dict[str, str]:
    """Build AWS Signature Version 4 headers compatible with S3, MinIO, and R2."""
    parsed = urlsplit(url)
    now = datetime.now(UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(payload).hexdigest()

    canonical_uri = quote(parsed.path or "/", safe="/-_.~")
    host_header = parsed.netloc
    headers_to_sign: dict[str, str] = {
        "host": host_header,
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
    }
    if content_type:
        headers_to_sign["content-type"] = content_type

    sorted_keys = sorted(headers_to_sign.keys())
    canonical_headers = "".join(f"{k}:{headers_to_sign[k]}\n" for k in sorted_keys)
    signed_headers = ";".join(sorted_keys)

    canonical_request = "\n".join(
        [
            method.upper(),
            canonical_uri,
            parsed.query,
            canonical_headers,
            signed_headers,
            payload_hash,
        ]
    )
    credential_scope = f"{date_stamp}/{region}/s3/aws4_request"
    string_to_sign = "\n".join(
        [
            "AWS4-HMAC-SHA256",
            amz_date,
            credential_scope,
            hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
        ]
    )
    k_date = _hmac_sha256(("AWS4" + secret_key).encode("utf-8"), date_stamp)
    k_region = _hmac_sha256(k_date, region)
    k_service = _hmac_sha256(k_region, "s3")
    k_signing = _hmac_sha256(k_service, "aws4_request")
    signature = hmac.new(
        k_signing, string_to_sign.encode("utf-8"), hashlib.sha256
    ).hexdigest()

    auth_header = (
        f"AWS4-HMAC-SHA256 Credential={access_key}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    out = {
        "Authorization": auth_header,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
    }
    if content_type:
        out["Content-Type"] = content_type
    return out


class S3CompatibleStorageAdapter:
    """Async AWS SigV4 HTTP adapter for MinIO, AWS S3, and Cloudflare R2."""

    def __init__(
        self,
        *,
        endpoint_url: str,
        bucket_name: str,
        access_key: str,
        secret_key: str,
        region: str = "us-east-1",
        key_prefix: str = "clinical-documents",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.endpoint_url = endpoint_url.rstrip("/")
        self.bucket_name = bucket_name.strip("/")
        self.access_key = access_key
        self.secret_key = secret_key
        self.region = region
        self.key_prefix = key_prefix.strip("/")
        self.transport = transport

    def _object_url(self, storage_key: str) -> str:
        safe_key = validate_storage_key(storage_key)
        prefix_part = f"{self.key_prefix}/" if self.key_prefix else ""
        return f"{self.endpoint_url}/{self.bucket_name}/{prefix_part}{safe_key}"

    def _bucket_url(self) -> str:
        return f"{self.endpoint_url}/{self.bucket_name}"

    async def _request(
        self,
        method: str,
        url: str,
        payload: bytes = b"",
        content_type: str | None = None,
    ) -> httpx.Response:
        headers = _sigv4_headers(
            method=method,
            url=url,
            access_key=self.access_key,
            secret_key=self.secret_key,
            region=self.region,
            payload=payload,
            content_type=content_type,
        )
        try:
            async with httpx.AsyncClient(
                timeout=20.0, transport=self.transport
            ) as client:
                return await client.request(
                    method, url, content=payload if payload else None, headers=headers
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Encrypted document storage service is unavailable.",
            ) from exc

    async def ensure_bucket_exists(self) -> None:
        """Create target S3/MinIO bucket when absent."""
        head_resp = await self._request("HEAD", self._bucket_url())
        if head_resp.status_code == 200:
            return
        if head_resp.status_code == 404:
            put_resp = await self._request("PUT", self._bucket_url())
            if put_resp.status_code in (200, 204, 409):
                return
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to verify object storage bucket.",
        )

    async def put_bytes(
        self,
        storage_key: str,
        data: bytes,
        *,
        content_type: str = "application/octet-stream",
    ) -> None:
        resp = await self._request(
            "PUT",
            self._object_url(storage_key),
            payload=data,
            content_type=content_type,
        )
        if resp.status_code not in (200, 201, 204):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to store encrypted clinical document in object storage.",
            )

    async def get_bytes(self, storage_key: str) -> bytes | None:
        resp = await self._request("GET", self._object_url(storage_key))
        if resp.status_code == 404:
            return None
        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to retrieve encrypted clinical document from object storage.",
            )
        return resp.content

    async def exists(self, storage_key: str) -> bool:
        resp = await self._request("HEAD", self._object_url(storage_key))
        return resp.status_code == 200

    async def delete(self, storage_key: str) -> None:
        resp = await self._request("DELETE", self._object_url(storage_key))
        if resp.status_code not in (200, 204, 404):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to delete clinical document from object storage.",
            )


def get_clinical_storage_backend(
    settings: Settings | None = None,
) -> DocumentStorageBackend:
    """Resolve the active clinical document storage backend from settings."""
    cfg = settings or get_settings()
    if cfg.storage_backend == "s3":
        return S3CompatibleStorageAdapter(
            endpoint_url=cfg.s3_endpoint_url,
            bucket_name=cfg.s3_bucket_name,
            access_key=cfg.s3_access_key,
            secret_key=cfg.s3_secret_key,
            region=cfg.s3_region,
            key_prefix=cfg.s3_key_prefix,
        )

    raw = Path(cfg.clinical_storage_dir)
    if not raw.is_absolute():
        raw = Path(__file__).resolve().parents[2] / raw
    return LocalDiskStorageAdapter(raw)
