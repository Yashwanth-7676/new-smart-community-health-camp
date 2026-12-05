"""Regression tests for STEP 04A SMTP authentication, outbox retention, and proxy config."""

import smtplib
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from app.core.config import Settings
from app.models.operations import DeliveryStatus
from app.services.delivery_adapter import deliver_email_notification
from app.services.email_service import EmailService


def _make_smtp_mock() -> tuple[MagicMock, MagicMock]:
    client = MagicMock()
    cm = MagicMock()
    cm.__enter__.return_value = client
    cm.__exit__.return_value = False
    factory = MagicMock(return_value=cm)
    return factory, client


def test_email_service_respects_smtp_enabled_and_skips_outbox_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    factory, _ = _make_smtp_mock()
    monkeypatch.setattr(smtplib, "SMTP", factory)

    cfg = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
        smtp_enabled=False,
        smtp_host="smtp.example.org",
    )
    svc = EmailService(settings=cfg)
    svc.send_email("user@example.com", "Verify", "Body", token_for_test="secret-token")

    factory.assert_not_called()
    assert svc.outbox == []


def test_email_service_authenticates_when_smtp_credentials_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    factory, client = _make_smtp_mock()
    monkeypatch.setattr(smtplib, "SMTP", factory)

    cfg = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
        smtp_enabled=True,
        smtp_host="smtp.example.org",
        smtp_port=587,
        smtp_use_tls=True,
        smtp_username="mailer-user",
        smtp_password="mailer-secret-password",
    )
    svc = EmailService(settings=cfg)
    svc.send_email("user@example.com", "Verify", "Body", token_for_test="tok-123")

    factory.assert_called_once_with("smtp.example.org", 587, timeout=5)
    client.starttls.assert_called_once()
    client.login.assert_called_once_with("mailer-user", "mailer-secret-password")
    client.send_message.assert_called_once()
    assert svc.outbox == []


def test_email_service_unauthenticated_when_credentials_absent(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    factory, client = _make_smtp_mock()
    monkeypatch.setattr(smtplib, "SMTP", factory)

    cfg = Settings(
        app_env="development",
        smtp_enabled=True,
        smtp_host="localhost",
        smtp_port=1025,
        smtp_use_tls=False,
        smtp_username="",
        smtp_password="",
    )
    svc = EmailService(settings=cfg)
    svc.send_email("dev@example.com", "Mailpit", "Body")

    factory.assert_called_once_with("localhost", 1025, timeout=5)
    client.starttls.assert_not_called()
    client.login.assert_not_called()
    client.send_message.assert_called_once()
    assert svc.outbox == []


def test_email_service_test_env_retains_outbox_without_smtp_socket(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    factory, _ = _make_smtp_mock()
    monkeypatch.setattr(smtplib, "SMTP", factory)

    cfg = Settings(app_env="test", smtp_enabled=True, smtp_host="smtp.example.org")
    svc = EmailService(settings=cfg)
    svc.send_email("test@example.com", "Subject", "Body", token_for_test="tok-test")

    factory.assert_not_called()
    assert len(svc.outbox) == 1
    assert svc.outbox[0].token_preview == "tok-test"


def test_email_service_logs_exception_class_without_secrets_or_pii(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.services.email_service as email_service_mod

    def _raise(*_args, **_kwargs):
        raise smtplib.SMTPAuthenticationError(535, b"Invalid credentials for user@example.com")

    recorded: list[str] = []

    def _capture_warning(msg: str, *args: object) -> None:
        recorded.append(msg % args if args else msg)

    monkeypatch.setattr(smtplib, "SMTP", _raise)
    monkeypatch.setattr(email_service_mod.logger, "warning", _capture_warning)
    cfg = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
        smtp_enabled=True,
        smtp_host="smtp.example.org",
        smtp_username="mailer-user",
        smtp_password="super-secret-password",
    )
    svc = EmailService(settings=cfg)

    svc.send_email(
        "sensitive-patient@example.com",
        "Reset Password",
        "Secret body",
        token_for_test="raw-reset-token-999",
    )

    logged = "\n".join(recorded)
    assert "SMTPAuthenticationError" in logged
    assert "sensitive-patient@example.com" not in logged
    assert "super-secret-password" not in logged
    assert "raw-reset-token-999" not in logged
    assert svc.outbox == []


def test_delivery_adapter_authenticates_and_handles_smtp_exception(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    factory, client = _make_smtp_mock()
    monkeypatch.setattr(smtplib, "SMTP", factory)

    cfg = Settings(
        _env_file=None,
        app_env="production",
        jwt_secret_key="a-strong-random-production-secret-key-at-least-32-chars",
        field_encryption_key="B" * 43 + "=",
        cookie_secure=True,
        smtp_enabled=True,
        smtp_host="smtp.example.org",
        smtp_port=587,
        smtp_use_tls=True,
        smtp_username="notify-user",
        smtp_password="notify-password",
    )
    ok = deliver_email_notification(
        to_email="patient@example.com",
        subject="Camp Reminder",
        body="Tomorrow at 9 AM",
        settings=cfg,
    )
    assert ok.status == DeliveryStatus.SENT
    client.login.assert_called_once_with("notify-user", "notify-password")

    def _raise_smtp(*_args, **_kwargs):
        raise smtplib.SMTPConnectError(421, b"Service unavailable")

    monkeypatch.setattr(smtplib, "SMTP", _raise_smtp)
    failed = deliver_email_notification(
        to_email="patient@example.com",
        subject="Camp Reminder",
        body="Tomorrow at 9 AM",
        settings=cfg,
    )
    assert failed.status == DeliveryStatus.FAILED
    assert failed.failure_category == "SMTP_CONNECTION_ERROR"
    assert failed.failure_detail == "SMTPConnectError"


def test_dockerfile_proxy_headers_configuration_is_loopback_safe() -> None:
    dockerfile = (Path(__file__).resolve().parents[1] / "Dockerfile").read_text(encoding="utf-8")
    assert "--proxy-headers" in dockerfile
    assert "--forwarded-allow-ips" in dockerfile
    assert "${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}" in dockerfile
    assert '--forwarded-allow-ips "*"' not in dockerfile
    assert "--forwarded-allow-ips *" not in dockerfile
