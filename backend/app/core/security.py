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


def _get_aes_key() -> bytes:
    """Decode and validate the 32-byte AES-256-GCM field encryption key."""
    raw = get_settings().field_encryption_key
    key = base64.urlsafe_b64decode(raw.encode("utf-8"))
    if len(key) != 32:
        raise ValueError("SCHCMS_FIELD_ENCRYPTION_KEY must decode to 32 bytes.")
    return key


def encrypt_field(plaintext: str | None) -> bytes | None:
    """Encrypt a sensitive string field using AES-256-GCM with a random 96-bit nonce."""
    if plaintext is None or plaintext == "":
        return None
    nonce = os.urandom(12)
    aesgcm = AESGCM(_get_aes_key())
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), None)
    return nonce + ciphertext


def decrypt_field(blob: bytes | None) -> str | None:
    """Decrypt an AES-256-GCM encrypted field."""
    if not blob:
        return None
    nonce, ciphertext = blob[:12], blob[12:]
    aesgcm = AESGCM(_get_aes_key())
    plaintext = aesgcm.decrypt(nonce, ciphertext, None)
    return plaintext.decode("utf-8")


def encrypt_bytes(raw: bytes) -> bytes:
    """Encrypt arbitrary document bytes using AES-256-GCM with a random 96-bit nonce."""
    nonce = os.urandom(12)
    aesgcm = AESGCM(_get_aes_key())
    ciphertext = aesgcm.encrypt(nonce, raw, None)
    return nonce + ciphertext


def decrypt_bytes(blob: bytes) -> bytes:
    """Decrypt AES-256-GCM encrypted document bytes."""
    nonce, ciphertext = blob[:12], blob[12:]
    aesgcm = AESGCM(_get_aes_key())
    return aesgcm.decrypt(nonce, ciphertext, None)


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
