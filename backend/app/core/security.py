"""Cryptographic utilities: Argon2id hashing, JWT tokens, and AES-256-GCM field encryption."""

import base64
import hashlib
import os
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.core.config import get_settings

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
)


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def generate_opaque_token(nbytes: int = 48) -> str:
    """Generate a cryptographically random URL-safe token."""
    return secrets.token_urlsafe(nbytes)


def hash_token(raw_token: str) -> str:
    """Hash an opaque token with SHA-256 before persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_access_token(
    subject: str,
    role: str,
    account_status: str,
    expires_delta: timedelta | None = None,
    token_version: int = 1,
) -> str:
    """Create a short-lived signed JWT access token."""
    settings = get_settings()
    now = datetime.now(UTC)
    expire = now + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "status": account_status,
        "typ": "access",
        "ver": token_version,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "jti": secrets.token_hex(12),
    }
    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    if payload.get("typ") != "access" or not payload.get("sub"):
        raise jwt.InvalidTokenError("Invalid access token claims.")
    return payload


_ENC_HEADER_PREFIX = b"ENC1:"


def _decode_aes_key(raw: str) -> bytes:
    """Decode and validate a 32-byte URL-safe Base64 AES-256-GCM key."""
    key = base64.urlsafe_b64decode(raw.encode("utf-8"))
    if len(key) != 32:
        raise ValueError("AES-256-GCM encryption key must decode to 32 bytes.")
    return key


def _get_aes_keyring() -> tuple[str, bytes, dict[str, bytes]]:
    """Return active key_id, active 32-byte key, and all configured key_id->key entries."""
    settings = get_settings()
    key_id = settings.field_encryption_key_id.strip()
    if not key_id or ":" in key_id:
        raise ValueError("SCHCMS_FIELD_ENCRYPTION_KEY_ID must be non-empty without ':'.")
    active_key = _decode_aes_key(settings.field_encryption_key)
    keyring: dict[str, bytes] = {key_id: active_key}
    for prev_id, prev_raw in settings.field_encryption_previous_keys.items():
        clean_id = prev_id.strip()
        if clean_id and clean_id not in keyring:
            keyring[clean_id] = _decode_aes_key(prev_raw)
    return key_id, active_key, keyring


def _get_aes_key() -> bytes:
    """Decode and validate the active 32-byte AES-256-GCM field encryption key."""
    _, active_key, _ = _get_aes_keyring()
    return active_key


_B64_ENVELOPE_PREFIX = "B64:"


def _unwrap_b64_blob(blob_or_text: bytes | str) -> bytes:
    """Decode `B64:<urlsafe_b64>` or raw Base64 text back to binary ciphertext bytes."""
    if isinstance(blob_or_text, bytes):
        return blob_or_text
    raw_str = (
        blob_or_text[len(_B64_ENVELOPE_PREFIX) :]
        if blob_or_text.startswith(_B64_ENVELOPE_PREFIX)
        else blob_or_text
    )
    return base64.urlsafe_b64decode(raw_str.encode("ascii"))


def get_ciphertext_key_id(blob: bytes | str | None) -> str | None:
    """Return the versioned key_id embedded in `blob`, or None for legacy blobs."""
    if not blob:
        return None
    raw_blob = _unwrap_b64_blob(blob)
    if not raw_blob.startswith(_ENC_HEADER_PREFIX):
        return None
    rest = raw_blob[len(_ENC_HEADER_PREFIX) :]
    sep_idx = rest.find(b":")
    if sep_idx <= 0:
        return None
    return rest[:sep_idx].decode("ascii", errors="ignore")


def needs_reencryption(blob: bytes | str | None) -> bool:
    """Return True when `blob` is non-empty and not encrypted with the active key_id."""
    if not blob:
        return False
    active_key_id, _, _ = _get_aes_keyring()
    return get_ciphertext_key_id(blob) != active_key_id


def encrypt_field(plaintext: str | None) -> bytes | None:
    """Encrypt a sensitive string field using AES-256-GCM with a key-versioned envelope."""
    if plaintext is None or plaintext == "":
        return None
    return encrypt_bytes(plaintext.encode("utf-8"))


def decrypt_field(blob: bytes | None) -> str | None:
    """Decrypt a key-versioned or legacy AES-256-GCM encrypted field."""
    if not blob:
        return None
    return decrypt_bytes(blob).decode("utf-8")


def encrypt_field_b64(plaintext: str | None) -> str | None:
    """Encrypt string field as an ASCII `B64:<urlsafe_b64>` envelope for TEXT columns."""
    blob = encrypt_field(plaintext)
    if blob is None:
        return None
    return _B64_ENVELOPE_PREFIX + base64.urlsafe_b64encode(blob).decode("ascii")


def decrypt_field_b64(value: str | bytes | None) -> str | None:
    """Decrypt a `B64:` text envelope, raw Base64 text, or legacy raw `bytes` field."""
    if not value:
        return None
    if isinstance(value, bytes):
        return decrypt_field(value)
    return decrypt_field(_unwrap_b64_blob(value))


def encrypt_bytes(raw: bytes) -> bytes:
    """Encrypt arbitrary document bytes with key-versioned `ENC1:<key_id>:<nonce><ct>`."""
    key_id, active_key, _ = _get_aes_keyring()
    nonce = os.urandom(12)
    aesgcm = AESGCM(active_key)
    ciphertext = aesgcm.encrypt(nonce, raw, None)
    return _ENC_HEADER_PREFIX + key_id.encode("ascii") + b":" + nonce + ciphertext


def decrypt_bytes(blob: bytes) -> bytes:
    """Decrypt key-versioned (`ENC1:<key_id>:...`) or legacy AES-256-GCM document bytes."""
    _, _, keyring = _get_aes_keyring()
    if blob.startswith(_ENC_HEADER_PREFIX):
        rest = blob[len(_ENC_HEADER_PREFIX) :]
        sep_idx = rest.find(b":")
        if sep_idx > 0:
            key_id = rest[:sep_idx].decode("ascii", errors="ignore")
            payload = rest[sep_idx + 1 :]
            key = keyring.get(key_id)
            if key is None:
                raise ValueError(f"Unknown encryption key_id: {key_id}")
            nonce, ciphertext = payload[:12], payload[12:]
            return AESGCM(key).decrypt(nonce, ciphertext, None)

    nonce, ciphertext = blob[:12], blob[12:]
    last_exc: Exception | None = None
    for candidate_key in keyring.values():
        try:
            return AESGCM(candidate_key).decrypt(nonce, ciphertext, None)
        except Exception as exc:
            last_exc = exc
    assert last_exc is not None
    raise last_exc


_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_formula_cell(value: object) -> str:
    """Neutralize spreadsheet formula injection in CSV exports."""
    text = "" if value is None else str(value)
    if text and text[0] in _FORMULA_PREFIXES:
        return "'" + text
    return text


def sanitize_content_disposition_filename(
    filename: str | None, fallback: str = "download.bin"
) -> str:
    """Strip header-injection characters, quotes, and path separators from filenames."""
    raw = (filename or "").strip()
    base = raw.replace("\\", "/").split("/")[-1]
    cleaned = re.sub(r'[^A-Za-z0-9._\- ]+', "_", base).strip(" .")
    return (cleaned or fallback)[:120]
