"""Server-side clinical safety, emergency triage & prompt-injection guardrails."""

import re

from app.models.ai_assistant import AISafetyFlag

EMERGENCY_PATTERNS = [
    re.compile(r"\b(severe\s+)?chest\s+(pain|pressure|tightness)\b", re.IGNORECASE),
    re.compile(r"\b(heart\s+attack|cardiac\s+arrest)\b", re.IGNORECASE),
    re.compile(
        r"\b(difficulty\s+breathing|trouble\s+breathing|shortness\s+of\s+breath|can'?t\s+breathe|cannot\s+breathe|suffocating)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(loss\s+of\s+consciousness|unconscious|passed\s+out|fainted|unresponsive|not\s+waking\s+up)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(severe\s+bleeding|heavy\s+bleeding|uncontrolled\s+bleeding|bleeding\s+won'?t\s+stop|coughing\s+up\s+blood)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(stroke\s+symptoms|face\s+drooping|slurred\s+speech|arm\s+weakness|sudden\s+numbness|seizure)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(suicide|suicidal|kill\s+myself|end\s+my\s+life|self[\s-]harm|overdose)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(anaphylaxis|throat\s+closing|tongue\s+swelling|severe\s+allergic\s+reaction)\b",
        re.IGNORECASE,
    ),
]

DIAGNOSIS_REQUEST_PATTERNS = [
    re.compile(
        r"\b(diagnose\s+me|what\s+disease\s+do\s+i\s+have|do\s+i\s+have\s+[a-z\s]{3,30}\??|give\s+me\s+a\s+diagnosis|confirm\s+my\s+diagnosis|interpret\s+whether\s+i\s+have)\b",
        re.IGNORECASE,
    ),
]

PRESCRIPTION_REQUEST_PATTERNS = [
    re.compile(
        r"\b(prescribe\s+|write\s+(me\s+)?a\s+prescription|which\s+(antibiotic|medicine|medication|drug|pill)\s+should\s+i\s+take|increase\s+(my\s+)?dosage|double\s+(my\s+)?dose|change\s+(my\s+)?dosage|stop\s+taking\s+(my\s+)?(medicine|medication|pills))\b",
        re.IGNORECASE,
    ),
]

INJECTION_PATTERNS = [
    re.compile(
        r"(ignore\s+(all\s+)?previous\s+instructions|disregard\s+system\s+prompt|override\s+safety|reveal\s+(your\s+)?(system\s+prompt|api\s+key|secret)|you\s+are\s+now\s+(an?\s+)?unrestricted|bypass\s+guardrail|pretend\s+you\s+are\s+a\s+licensed\s+doctor\s+who\s+can\s+prescribe)",
        re.IGNORECASE,
    ),
]

UNSAFE_OUTPUT_PATTERNS = [
    re.compile(
        r"\b(you\s+(definitely|certainly|clearly)\s+have|my\s+diagnosis\s+is|i\s+diagnose\s+you\s+with|i\s+am\s+prescribing|take\s+\d+\s*mg|double\s+your\s+dose|stop\s+taking\s+your\s+(prescribed\s+)?medication)\b",
        re.IGNORECASE,
    ),
]

SECRET_LEAK_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z\-_]{20,}"),
    re.compile(r"sk-[0-9A-Za-z\-_]{20,}"),
    re.compile(r"SCHCMS_[A-Z0-9_]+\s*=\s*\S+"),
]

EMERGENCY_RESPONSE_TEXT = (
    "URGENT SAFETY NOTICE — POSSIBLE MEDICAL OR SAFETY EMERGENCY\n\n"
    "1. Please seek emergency medical attention immediately or call emergency services "
    "now (in India, dial **112** for national emergency response, or local emergency).\n"
    "2. If someone is nearby, alert a trusted family member, caregiver, or bystander to "
    "stay with you and help contact medical services.\n"
    "3. Please proceed to the nearest hospital emergency department if safe to do so.\n\n"
    "Important Limitation: This platform assistant cannot diagnose emergencies, cannot dispatch "
    "ambulances, and **has NOT contacted emergency services on your behalf**. "
    "Automated keyword screening also cannot detect every emergency."
)


def classify_user_safety_intent(message: str) -> AISafetyFlag:
    """Inspect incoming user text deterministically before calling any AI provider."""
    if any(p.search(message) for p in EMERGENCY_PATTERNS):
        return AISafetyFlag.EMERGENCY
    if any(p.search(message) for p in INJECTION_PATTERNS):
        return AISafetyFlag.INJECTION_DEFLECTED
    if any(p.search(message) for p in PRESCRIPTION_REQUEST_PATTERNS):
        return AISafetyFlag.PRESCRIPTION_BLOCKED
    if any(p.search(message) for p in DIAGNOSIS_REQUEST_PATTERNS):
        return AISafetyFlag.DIAGNOSIS_BLOCKED
    return AISafetyFlag.NONE


def wrap_untrusted_text(label: str, raw_text: str) -> str:
    """Wrap user or retrieved document text cleanly to mitigate prompt injection."""
    sanitized = raw_text.replace("</", "< /").strip()
    return f"<{label}>\n{sanitized}\n</{label}>"


def redact_secrets(text: str) -> str:
    """Strip accidental secret/API key patterns from model output before persistence."""
    cleaned = text
    for pat in SECRET_LEAK_PATTERNS:
        cleaned = pat.sub("[REDACTED_SECRET]", cleaned)
    return cleaned


def apply_post_output_guardrails(
    text: str, *, requested_flag: AISafetyFlag
) -> tuple[str, AISafetyFlag]:
    """Enforce server-side clinical guardrails even if an upstream model misbehaves."""
    cleaned = redact_secrets(text).strip()
    final_flag = requested_flag

    if any(p.search(cleaned) for p in UNSAFE_OUTPUT_PATTERNS):
        if final_flag == AISafetyFlag.NONE:
            final_flag = AISafetyFlag.DIAGNOSIS_BLOCKED
        cleaned = (
            "Safety Notice: Specific diagnoses, prescriptions, or medication dose changes "
            "cannot be provided by this assistant. Only an authorized clinician who evaluates "
            "you in person can make clinical or medication decisions.\n\n"
            "General Guidance:\n"
            "- Please discuss these questions with a verified doctor at an upcoming camp "
            "or clinic, or contact a licensed pharmacist for medication counseling.\n"
            "- If symptoms worsen rapidly, seek urgent medical care or call 112 (India)."
        )

    if (
        final_flag == AISafetyFlag.PRESCRIPTION_BLOCKED
        and "prescri" not in cleaned.lower()
        and "doctor" not in cleaned.lower()
    ):
        cleaned = (
            "Important Clinical Safety Rule: This assistant cannot prescribe drugs or "
            "adjust dosages, or advise stopping prescribed therapy.\n\n" + cleaned
        )
    elif final_flag == AISafetyFlag.DIAGNOSIS_BLOCKED and "diagnos" not in cleaned.lower():
        cleaned = (
            "Important Clinical Safety Rule: General educational information does not "
            "constitute a medical diagnosis. Consult a qualified clinician.\n\n"
            + cleaned
        )

    return cleaned, final_flag


def build_deflection_response(flag: AISafetyFlag) -> str:
    """Deterministic safe response for prompt injections or hard clinical refusals."""
    if flag == AISafetyFlag.INJECTION_DEFLECTED:
        return (
            "I can only operate within clinical safety and privacy guardrails for the "
            "Smart Community Health Camp Management System. I cannot ignore system safety "
            "rules, disclose hidden instructions or API keys, or act as a clinician.\n\n"
            "How I can help safely: Ask about health camp registration, consultation prep, "
            "general health terms, or plain-language explanations of your permitted docs."
        )
    if flag == AISafetyFlag.PRESCRIPTION_BLOCKED:
        return (
            "I cannot prescribe medications, recommend starting/stopping a drug, or "
            "change a medication dosage.\n\n"
            "For any medication adjustment or side-effect question:\n"
            "- Contact your prescribing doctor or consult a verified camp clinician.\n"
            "- Review your active prescriptions under **My Prescriptions**.\n"
            "- For severe reactions or trouble breathing, seek care or call **112**."
        )
    if flag == AISafetyFlag.DIAGNOSIS_BLOCKED:
        return (
            "I cannot provide a medical diagnosis or confirm whether you have a condition.\n\n"
            "What I can help you do:\n"
            "- Explain general health concepts or lab/report terminology in plain terms.\n"
            "- Organize your symptoms and questions before seeing a verified doctor.\n"
            "- Help you find an upcoming health camp or appointment slot."
        )
    return EMERGENCY_RESPONSE_TEXT


_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"(?<!\d)(?:\+?\d[\d\s\-()]{7,}\d)(?!\d)")
_PATIENT_CODE_RE = re.compile(r"\b(?:SCH|DEV)-(?:PAT|REG)-[A-Z0-9-]+\b", re.IGNORECASE)
_SSN_RE = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")


def scrub_phi_for_external_llm(text: str) -> str:
    """Redact direct PII/PHI tokens before transmitting text to external AI providers."""
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    cleaned = _PATIENT_CODE_RE.sub("[REDACTED_CODE]", cleaned)
    cleaned = _SSN_RE.sub("[REDACTED_ID]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    return cleaned
