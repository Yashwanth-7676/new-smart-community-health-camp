"""Secure CLI utility to provision an initial System Administrator."""

import argparse
import asyncio
import getpass
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import (  # noqa: E402
    AsyncSessionLocal,
    dispose_engine,
    normalize_asyncpg_url_and_connect_args,
)
from app.models.user import AccountStatus, User, UserRole  # noqa: E402
from app.schemas.auth import validate_strong_password  # noqa: E402
from app.services.audit_service import record_audit  # noqa: E402


def _validate_admin_email(email: str) -> str:
    try:
        validated = validate_email(email.strip(), check_deliverability=False)
        return validated.normalized.lower()
    except EmailNotValidError as exc:
        raise SystemExit(f"Invalid email address: {exc}") from exc


def _format_db_connection_error(exc: Exception) -> str:
    settings = get_settings()
    _, connect_args = normalize_asyncpg_url_and_connect_args(settings.database_url)
    ssl_state = "enabled" if connect_args.get("ssl") else "disabled"
    return (
        f"Database connection failed ({type(exc).__name__}) for target "
        f"{settings.sanitized_database_target} (SSL {ssl_state}).\n"
        "Verify that:\n"
        "  1. If targeting localhost, PostgreSQL or Docker `schcms-postgres` is running.\n"
        "  2. If targeting Neon/cloud PostgreSQL, SCHCMS_DATABASE_URL is set to the "
        "external connection URL with ?sslmode=require (not a Render internal hostname)."
    )


async def check_db_connectivity(*, dispose_on_exit: bool = True) -> None:
    """Verify database connectivity without printing secrets."""
    settings = get_settings()
    _, connect_args = normalize_asyncpg_url_and_connect_args(settings.database_url)
    ssl_state = "enabled" if connect_args.get("ssl") else "disabled"
    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT 1"))
        print(
            f"Database connection OK: {settings.sanitized_database_target} "
            f"(SSL {ssl_state})"
        )
    except (OSError, SQLAlchemyError) as exc:
        raise SystemExit(_format_db_connection_error(exc)) from exc
    finally:
        if dispose_on_exit:
            await dispose_engine()


async def provision_admin_cli(
    email: str,
    full_name: str,
    password: str,
    *,
    dispose_on_exit: bool = True,
) -> User:
    """Create an initial active ADMIN account via authorized backend CLI only."""
    normalized_email = _validate_admin_email(email)
    cleaned_name = full_name.strip()
    if len(cleaned_name) < 2:
        raise SystemExit("Full name must be at least 2 characters.")
    try:
        validate_strong_password(password)
    except ValueError as exc:
        raise SystemExit(f"Password does not meet security policy: {exc}") from exc

    try:
        async with AsyncSessionLocal() as db:
            existing = (
                await db.execute(select(User).where(User.email == normalized_email))
            ).scalar_one_or_none()
            if existing is not None:
                if existing.role == UserRole.ADMIN:
                    print(
                        f"ADMIN account already exists: {normalized_email} "
                        f"(id={existing.id}); no changes made."
                    )
                    return existing
                raise SystemExit(
                    f"Refusing to provision: {normalized_email} already exists "
                    f"with role {existing.role.value}."
                )

            admin = User(
                email=normalized_email,
                password_hash=hash_password(password),
                full_name=cleaned_name,
                role=UserRole.ADMIN,
                account_status=AccountStatus.ACTIVE,
                is_email_verified=True,
                privacy_consent_at=datetime.now(UTC),
            )
            db.add(admin)
            await db.flush()
            await record_audit(
                db,
                action="ADMIN_PROVISIONED_CLI",
                resource_type="user",
                resource_id=str(admin.id),
                outcome="SUCCESS",
                actor_id=admin.id,
                actor_role=UserRole.ADMIN.value,
                detail="Initial administrator provisioned via authorized backend CLI.",
            )
            await db.commit()
            await db.refresh(admin)
            print(f"Provisioned ADMIN account: {normalized_email} (id={admin.id})")
            return admin
    except (OSError, SQLAlchemyError) as exc:
        raise SystemExit(_format_db_connection_error(exc)) from exc
    finally:
        if dispose_on_exit:
            await dispose_engine()


def _resolve_credentials(args: argparse.Namespace) -> tuple[str, str, str]:
    email = args.email or os.environ.get("SCHCMS_INITIAL_ADMIN_EMAIL", "").strip()
    full_name = args.full_name or os.environ.get("SCHCMS_INITIAL_ADMIN_NAME", "").strip()
    password = args.password or os.environ.get("SCHCMS_INITIAL_ADMIN_PASSWORD", "")

    if not email:
        email = input("Initial Admin Email: ").strip()
    if not full_name:
        full_name = input("Initial Admin Full Name: ").strip()
    if not password:
        password = getpass.getpass("Initial Admin Password: ")
        confirm = getpass.getpass("Confirm Initial Admin Password: ")
        if password != confirm:
            raise SystemExit("Passwords do not match.")

    return email, full_name, password


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Provision an initial SCHCMS System Administrator"
    )
    parser.add_argument(
        "--check-db",
        action="store_true",
        help="Verify database connectivity only without creating a user",
    )
    parser.add_argument(
        "--email",
        help="Admin email (or set SCHCMS_INITIAL_ADMIN_EMAIL)",
    )
    parser.add_argument(
        "--full-name",
        help="Admin full name (or set SCHCMS_INITIAL_ADMIN_NAME)",
    )
    parser.add_argument(
        "--password",
        help="Admin password (prefer SCHCMS_INITIAL_ADMIN_PASSWORD or interactive prompt)",
    )
    args = parser.parse_args()
    if args.check_db:
        asyncio.run(check_db_connectivity())
        return
    email, full_name, password = _resolve_credentials(args)
    asyncio.run(provision_admin_cli(email, full_name, password))


if __name__ == "__main__":
    main()
