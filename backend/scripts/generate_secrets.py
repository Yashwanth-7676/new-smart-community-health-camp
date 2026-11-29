"""Generate cryptographically random secrets for local backend/.env setup."""

import base64
import secrets


def generate_jwt_secret() -> str:
    """Return a URL-safe random JWT signing secret (~64 characters)."""
    return secrets.token_urlsafe(48)


def generate_field_encryption_key() -> str:
    """Return a 32-byte URL-safe Base64 key compatible with AES-256-GCM."""
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")


def main() -> None:
    jwt_secret = generate_jwt_secret()
    aes_key = generate_field_encryption_key()
    print("# Paste these values into backend/.env (local/dev only - never commit secrets):")
    print(f"SCHCMS_JWT_SECRET_KEY={jwt_secret}")
    print(f"SCHCMS_FIELD_ENCRYPTION_KEY={aes_key}")


if __name__ == "__main__":
    main()
