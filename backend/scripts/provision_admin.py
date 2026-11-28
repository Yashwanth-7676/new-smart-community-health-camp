"""Secure CLI utility to provision an initial System Administrator."""

import argparse
import asyncio
from datetime import UTC, datetime

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.user import AccountStatus, User, UserRole
from app.schemas.auth import validate_strong_password


async def provision_admin_cli(email: str, full_name: str, password: str) -> None:
    """Create an initial active ADMIN account via CLI only."""
    validate_strong_password(password)
    normalized_email = email.strip().lower()

    async with AsyncSessionLocal() as db:
        existing = (
            await db.execute(select(User).where(User.email == normalized_email))
        ).scalar_one_or_none()
        if existing is not None:
            raise SystemExit(f"User {normalized_email} already exists.")

        admin = User(
            email=normalized_email,
            password_hash=hash_password(password),
            full_name=full_name.strip(),
            role=UserRole.ADMIN,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=datetime.now(UTC),
        )
        db.add(admin)
        await db.commit()
        print(f"Provisioned ADMIN account: {normalized_email} (id={admin.id})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Provision an SCHCMS Administrator")
    parser.add_argument("--email", required=True)
    parser.add_argument("--full-name", required=True)
    parser.add_argument("--password", required=True)
    args = parser.parse_args()
    asyncio.run(provision_admin_cli(args.email, args.full_name, args.password))


if __name__ == "__main__":
    main()
