"""Fixed, DLT-approved SMS template catalog and safe placeholder binding."""

import re
from dataclasses import dataclass

from app.core.config import Settings
from app.services.sms_provider import SmsTemplateMessage


@dataclass(frozen=True)
class SmsTemplateSpec:
    """Immutable provider template configuration and allowed placeholder names."""

    setting_name: str
    placeholders: tuple[str, ...]
    text: str


SMS_TEMPLATES: dict[str, SmsTemplateSpec] = {
    "patient_welcome": SmsTemplateSpec(
        "sms_template_welcome",
        (),
        "Welcome to Smart Community Health Camp. Your account is ready.",
    ),
    "phone_verification": SmsTemplateSpec(
        "sms_template_phone_verification",
        ("code", "expiry_minutes"),
        "Your Smart Community Health Camp verification code is {code}. "
        "It expires in {expiry_minutes} minutes.",
    ),
    "camp_registration": SmsTemplateSpec(
        "sms_template_camp_registration",
        ("camp_name", "date", "time", "venue", "reference"),
        "Registration confirmed: {camp_name} on {date} at {time}, {venue}. "
        "Ref: {reference}.",
    ),
    "camp_reminder": SmsTemplateSpec(
        "sms_template_camp_reminder",
        ("camp_name", "date", "time", "venue", "reference"),
        "Reminder: {camp_name} is on {date} at {time}, {venue}. Ref: {reference}.",
    ),
    "camp_rescheduled": SmsTemplateSpec(
        "sms_template_camp_rescheduled",
        ("camp_name", "date", "time", "venue", "reference"),
        "Schedule update: {camp_name} is now on {date} at {time}, {venue}. "
        "Ref: {reference}.",
    ),
    "camp_cancelled": SmsTemplateSpec(
        "sms_template_camp_cancelled",
        ("camp_name", "date", "time", "venue", "reference"),
        "Cancellation update: {camp_name} on {date} at {time} at {venue} is "
        "cancelled. Ref: {reference}.",
    ),
    "appointment_reminder": SmsTemplateSpec(
        "sms_template_appointment_reminder",
        ("date", "time", "venue", "reference"),
        "Reminder: your appointment is on {date} at {time}, {venue}. "
        "Ref: {reference}.",
    ),
    "appointment_rescheduled": SmsTemplateSpec(
        "sms_template_appointment_rescheduled",
        ("date", "time", "venue", "reference"),
        "Schedule update: your appointment is now on {date} at {time}, {venue}. "
        "Ref: {reference}.",
    ),
    "appointment_cancelled": SmsTemplateSpec(
        "sms_template_appointment_cancelled",
        ("date", "time", "venue", "reference"),
        "Cancellation update: your appointment on {date} at {time} at {venue} is "
        "cancelled. Ref: {reference}.",
    ),
}

_NON_PRINTABLE = re.compile(r"[\x00-\x1f\x7f]")
_PHONE_SEPARATORS = re.compile(r"[\s().-]")


def normalize_phone_number(phone: str) -> str:
    """Normalize supported Indian and E.164 numbers before provider use."""
    candidate = _PHONE_SEPARATORS.sub("", phone.strip())
    if candidate.startswith("00"):
        candidate = f"+{candidate[2:]}"
    if candidate.startswith("+"):
        digits = candidate[1:]
    else:
        digits = candidate
        if len(digits) == 10 and digits[0] in "6789":
            digits = f"91{digits}"
        candidate = f"+{digits}"
    if not digits.isdigit() or not 8 <= len(digits) <= 15:
        raise ValueError("Phone number must be a valid E.164 number.")
    return candidate


def mask_phone_number(phone: str) -> str:
    """Return a short masked E.164 value suitable for delivery logs."""
    normalized = normalize_phone_number(phone)
    digits = normalized[1:]
    return f"+{digits[:2]}******{digits[-2:]}"


def _safe_placeholder(value: str) -> str:
    value = _NON_PRINTABLE.sub(" ", str(value))
    return " ".join(value.split())[:100]


def build_sms_template_message(
    *,
    settings: Settings,
    template_key: str,
    recipient: str,
    values: dict[str, str],
) -> SmsTemplateMessage:
    """Bind exactly the static template's placeholders, never arbitrary body text."""
    spec = SMS_TEMPLATES.get(template_key)
    if spec is None:
        raise ValueError("Unknown SMS template.")
    if set(values) != set(spec.placeholders):
        raise ValueError("SMS template values do not match its approved placeholders.")

    normalized_values = tuple(_safe_placeholder(values[name]) for name in spec.placeholders)
    if any(not value for value in normalized_values):
        raise ValueError("SMS template placeholders cannot be empty.")

    template_id = getattr(settings, spec.setting_name).strip()
    if not template_id:
        if settings.sms_provider == "msg91":
            raise ValueError(f"DLT template ID is not configured for {template_key}.")
        template_id = f"console:{template_key}"

    sender_id = settings.sms_msg91_sender_id.strip() or "CONSOLE"
    return SmsTemplateMessage(
        template_key=template_key,
        template_id=template_id,
        sender_id=sender_id,
        recipient=normalize_phone_number(recipient),
        variables=normalized_values,
    )
