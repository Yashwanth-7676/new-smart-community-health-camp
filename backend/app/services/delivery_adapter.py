"""Provider-independent notification delivery adapters with honest status reporting."""

import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

from app.core.config import Settings, get_settings
from app.models.operations import DeliveryStatus
from app.services.email_service import EmailService, get_email_service


@dataclass
class ChannelDeliveryResult:
    """Explicit result distinguishing persisted in-app items from external delivery."""

    status: DeliveryStatus
    failure_category: str | None = None
    failure_detail: str | None = None


def _effective_settings() -> Settings:
    from app.main import app as fastapi_app

    override = fastapi_app.dependency_overrides.get(get_settings)
    return override() if override is not None else get_settings()


def _effective_mailer() -> EmailService:
    from app.main import app as fastapi_app

    override = fastapi_app.dependency_overrides.get(get_email_service)
    return override() if override is not None else get_email_service()


def deliver_email_notification(
    *,
    to_email: str,
    subject: str,
    body: str,
    settings: Settings | None = None,
    mailer: EmailService | None = None,
) -> ChannelDeliveryResult:
    """Deliver non-sensitive email notification ONLY when email transport is configured."""
    cfg = settings or _effective_settings()
    if cfg.app_env == "test":
        active_mailer = mailer or _effective_mailer()
        active_mailer.send_email(to_email=to_email, subject=subject, body=body)
        return ChannelDeliveryResult(status=DeliveryStatus.SENT)

    if not cfg.smtp_enabled or not cfg.smtp_host:
        return ChannelDeliveryResult(
            status=DeliveryStatus.FAILED,
            failure_category="PROVIDER_NOT_CONFIGURED",
            failure_detail="SMTP delivery is disabled or unconfigured in environment.",
        )

    msg = EmailMessage()
    msg["From"] = cfg.smtp_from_email
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(body)

    try:
        with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=5) as client:
            if cfg.smtp_use_tls:
                client.starttls()
            if cfg.smtp_username.strip():
                client.login(cfg.smtp_username, cfg.smtp_password)
            client.send_message(msg)
        return ChannelDeliveryResult(status=DeliveryStatus.SENT)
    except (smtplib.SMTPException, OSError) as exc:
        return ChannelDeliveryResult(
            status=DeliveryStatus.FAILED,
            failure_category="SMTP_CONNECTION_ERROR",
            failure_detail=type(exc).__name__,
        )


def deliver_sms_notification(*, settings: Settings | None = None) -> ChannelDeliveryResult:
    """Optional SMS adapter reporting honest failure unless a provider is configured."""
    cfg = settings or get_settings()
    if not cfg.sms_provider.strip():
        return ChannelDeliveryResult(
            status=DeliveryStatus.FAILED,
            failure_category="PROVIDER_NOT_CONFIGURED",
            failure_detail="No SMS gateway provider configured.",
        )
    return ChannelDeliveryResult(
        status=DeliveryStatus.FAILED,
        failure_category="PROVIDER_NOT_IMPLEMENTED",
        failure_detail="Configured SMS gateway adapter requires live credentials.",
    )


def deliver_push_notification(*, settings: Settings | None = None) -> ChannelDeliveryResult:
    """Optional Web Push adapter reporting honest failure unless configured."""
    cfg = settings or get_settings()
    if not cfg.push_provider.strip():
        return ChannelDeliveryResult(
            status=DeliveryStatus.FAILED,
            failure_category="PROVIDER_NOT_CONFIGURED",
            failure_detail="No Web Push VAPID provider configured.",
        )
    return ChannelDeliveryResult(
        status=DeliveryStatus.FAILED,
        failure_category="PROVIDER_NOT_IMPLEMENTED",
        failure_detail="Configured Push adapter requires live keys.",
    )
