"""Provider-neutral SMS contract and the console and MSG91 adapters."""

import logging
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

MSG91_FLOW_ENDPOINT = "https://control.msg91.com/api/v5/flow"


@dataclass(frozen=True)
class SmsTemplateMessage:
    """A DLT-approved template and its ordered placeholder values."""

    template_key: str
    template_id: str
    sender_id: str
    recipient: str
    variables: tuple[str, ...]


@dataclass(frozen=True)
class SmsProviderResult:
    """Provider outcome without retaining response bodies or message content."""

    accepted: bool
    response_code: str | None
    retryable: bool
    error_category: str | None = None


class SmsProvider(Protocol):
    """Common contract for SMS and future WhatsApp providers."""

    name: str

    async def send_template(
        self, message: SmsTemplateMessage
    ) -> SmsProviderResult: ...


class ConsoleSmsProvider:
    """Development/test provider that logs only non-sensitive delivery metadata."""

    name = "console"

    async def send_template(self, message: SmsTemplateMessage) -> SmsProviderResult:
        logger.info("sms_console accepted template=%s", message.template_key)
        return SmsProviderResult(
            accepted=True,
            response_code="CONSOLE_ONLY",
            retryable=False,
        )


class Msg91SmsProvider:
    """MSG91 Flow API adapter using DLT template IDs and environment credentials."""

    name = "msg91"

    def __init__(
        self,
        settings: Settings,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings
        self._transport = transport

    async def send_template(self, message: SmsTemplateMessage) -> SmsProviderResult:
        if not self._settings.sms_msg91_auth_key.strip():
            return SmsProviderResult(False, None, False, "PROVIDER_NOT_CONFIGURED")

        recipient: dict[str, str] = {"mobiles": message.recipient.lstrip("+")}
        recipient.update(
            {f"var{index}": value for index, value in enumerate(message.variables, start=1)}
        )
        payload = {
            "template_id": message.template_id,
            "sender": message.sender_id,
            "short_url": "0",
            "recipients": [recipient],
        }
        try:
            async with httpx.AsyncClient(
                timeout=10.0,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    MSG91_FLOW_ENDPOINT,
                    headers={
                        "authkey": self._settings.sms_msg91_auth_key,
                        "Content-Type": "application/json",
                    },
                    json=payload,
                )
        except httpx.TimeoutException:
            return SmsProviderResult(False, None, True, "PROVIDER_TIMEOUT")
        except httpx.RequestError:
            return SmsProviderResult(False, None, True, "PROVIDER_CONNECTION_ERROR")

        response_code = str(response.status_code)
        if response.is_success:
            return SmsProviderResult(True, response_code, False)
        return SmsProviderResult(
            accepted=False,
            response_code=response_code,
            retryable=response.status_code == 429 or response.status_code >= 500,
            error_category="PROVIDER_REJECTED",
        )


class WhatsAppProviderSlot:
    """Unimplemented WhatsApp adapter slot preserving the shared provider contract."""

    name = "whatsapp"

    async def send_template(self, message: SmsTemplateMessage) -> SmsProviderResult:
        del message
        return SmsProviderResult(False, None, False, "PROVIDER_NOT_IMPLEMENTED")


def get_sms_provider(settings: Settings | None = None) -> SmsProvider:
    """Construct the explicitly configured provider; never silently fall back."""
    cfg = settings or get_settings()
    if cfg.sms_provider == "console" or (
        not cfg.sms_provider and cfg.app_env in ("development", "test")
    ):
        return ConsoleSmsProvider()
    if cfg.sms_provider == "msg91":
        return Msg91SmsProvider(cfg)
    raise ValueError("No SMS provider is configured.")
