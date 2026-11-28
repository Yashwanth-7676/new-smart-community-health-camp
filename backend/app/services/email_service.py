"""Email delivery service for verification and password recovery flows."""

import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

from app.core.config import Settings, get_settings


@dataclass
class OutboundEmail:
    """Captured email record used by tests and local Mailpit inspection."""

    to_email: str
    subject: str
    body: str
    token_preview: str | None = None


class EmailService:
    """Sends transactional emails via SMTP with graceful local dev fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.outbox: list[OutboundEmail] = []

    def send_email(
        self,
        to_email: str,
        subject: str,
        body: str,
        token_for_test: str | None = None,
    ) -> None:
        """Deliver an email via SMTP or record safely in memory during tests/dev."""
        self.outbox.append(
            OutboundEmail(
                to_email=to_email,
                subject=subject,
                body=body,
                token_preview=token_for_test,
            )
        )
        if self.settings.app_env == "test":
            return

        msg = EmailMessage()
        msg["From"] = self.settings.smtp_from_email
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)

        try:
            with smtplib.SMTP(
                self.settings.smtp_host,
                self.settings.smtp_port,
                timeout=2,
            ) as client:
                if self.settings.smtp_use_tls:
                    client.starttls()
                client.send_message(msg)
        except OSError:
            # Local dev environments without Mailpit running continue cleanly.
            return

    def send_verification_email(self, to_email: str, raw_token: str) -> None:
        """Send an email address verification link."""
        verify_url = f"{self.settings.frontend_url}/auth/verify-email?token={raw_token}"
        body = (
            "Welcome to PulseCamp Health.\n\n"
            f"Verify your email address by opening:\n{verify_url}\n\n"
            "This link expires in 24 hours."
        )
        self.send_email(
            to_email,
            "Verify your PulseCamp Health account",
            body,
            token_for_test=raw_token,
        )

    def send_password_reset_email(self, to_email: str, raw_token: str) -> None:
        """Send a password reset link."""
        reset_url = f"{self.settings.frontend_url}/auth/reset-password?token={raw_token}"
        body = (
            "A password reset was requested for your PulseCamp Health account.\n\n"
            f"Reset your password here:\n{reset_url}\n\n"
            "This link expires in 30 minutes. If you did not request this, ignore this email."
        )
        self.send_email(
            to_email,
            "Reset your PulseCamp Health password",
            body,
            token_for_test=raw_token,
        )


email_service = EmailService()


def get_email_service() -> EmailService:
    """FastAPI dependency returning the active EmailService instance."""
    return email_service
