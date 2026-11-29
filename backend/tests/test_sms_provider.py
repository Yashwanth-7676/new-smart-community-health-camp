import json
import logging

import httpx
import pytest

from app.core.config import Settings
from app.services.sms_provider import (
    ConsoleSmsProvider,
    Msg91SmsProvider,
    SmsTemplateMessage,
    get_sms_provider,
)
from app.services.sms_templates import SMS_TEMPLATES, build_sms_template_message


def _message() -> SmsTemplateMessage:
    return SmsTemplateMessage(
        template_key="camp_registration",
        template_id="dlt-template-1",
        sender_id="SCHCMS",
        recipient="+919876543210",
        variables=("Community Camp", "10 June", "10:00 AM", "Mysuru", "REF123"),
    )


async def test_msg91_sends_only_template_id_and_placeholders() -> None:
    captured: dict[str, object] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        captured["headers"] = request.headers
        captured["payload"] = json.loads(request.content)
        return httpx.Response(200, json={"message": "accepted"})

    provider = Msg91SmsProvider(
        Settings(
            app_env="test",
            sms_msg91_auth_key="test-auth-key",
        ),
        transport=httpx.MockTransport(handler),
    )

    result = await provider.send_template(_message())

    assert result.accepted is True
    assert result.response_code == "200"
    assert result.retryable is False
    assert captured["headers"]["authkey"] == "test-auth-key"
    assert captured["payload"] == {
        "template_id": "dlt-template-1",
        "sender": "SCHCMS",
        "short_url": "0",
        "recipients": [
            {
                "mobiles": "919876543210",
                "var1": "Community Camp",
                "var2": "10 June",
                "var3": "10:00 AM",
                "var4": "Mysuru",
                "var5": "REF123",
            }
        ],
    }


async def test_msg91_retryability_uses_status_without_response_body() -> None:
    async def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, text="contains sensitive upstream response")

    provider = Msg91SmsProvider(
        Settings(app_env="test", sms_msg91_auth_key="test-auth-key"),
        transport=httpx.MockTransport(handler),
    )

    result = await provider.send_template(_message())

    assert result.accepted is False
    assert result.response_code == "503"
    assert result.retryable is True
    assert result.error_category == "PROVIDER_REJECTED"
    assert "sensitive" not in repr(result)


async def test_console_provider_does_not_log_recipient_or_template_values(caplog) -> None:
    provider_logger = logging.getLogger("app.services.sms_provider")
    was_disabled = provider_logger.disabled
    provider_logger.disabled = False
    caplog.set_level(logging.INFO, logger=provider_logger.name)

    try:
        await ConsoleSmsProvider().send_template(_message())

        assert "+919876543210" not in caplog.text
        assert "Community Camp" not in caplog.text
        assert "REF123" not in caplog.text
        assert "camp_registration" in caplog.text
    finally:
        provider_logger.disabled = was_disabled


def test_provider_factory_uses_console_only_for_local_environments() -> None:
    assert isinstance(get_sms_provider(Settings(app_env="development")), ConsoleSmsProvider)
    assert isinstance(get_sms_provider(Settings(app_env="test")), ConsoleSmsProvider)


def test_console_provider_cannot_be_enabled_in_production() -> None:
    with pytest.raises(ValueError, match="not permitted"):
        Settings(
            app_env="production",
            jwt_secret_key="a-safe-production-jwt-secret-with-40-characters",
            field_encryption_key="BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=",
            cookie_secure=True,
            sms_provider="console",
        )


def test_sms_templates_reject_unapproved_fields_and_clinical_content() -> None:
    settings = Settings(app_env="test", sms_provider="console")
    spec = SMS_TEMPLATES["camp_registration"]
    assert all(
        word not in spec.text.casefold()
        for word in ("diagnosis", "result", "medicine", "prescription")
    )
    with pytest.raises(ValueError, match="placeholders"):
        build_sms_template_message(
            settings=settings,
            template_key="camp_registration",
            recipient="+919876543210",
            values={
                "camp_name": "Community Camp",
                "date": "10 June",
                "time": "10:00 AM",
                "venue": "Mysuru",
                "reference": "REF123",
                "diagnosis": "not allowed",
            },
        )

