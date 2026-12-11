"""Application settings loaded safely from environment variables."""

from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration for the SCHCMS backend."""

    model_config = SettingsConfigDict(
        env_prefix="SCHCMS_",
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Smart Community Health Camp Management System"
    app_version: str = "0.3.0"
    app_env: Literal["development", "test", "staging", "production"] = "development"
    debug: bool = True

    api_prefix: str = "/api"
    api_v1_prefix: str = "/api/v1"

    database_url: str = Field(
        default="postgresql+asyncpg://schcms:schcms_dev_password_change_me@localhost:5432/schcms",
        description="Async SQLAlchemy connection string (PostgreSQL 16 default).",
    )
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_echo: bool = False

    jwt_secret_key: str = "dev-only-replace-with-random-64-char-secret"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 7
    remember_me_refresh_days: int = 30
    email_verify_expire_hours: int = 24
    require_email_verification: bool | None = None
    demo_mode_enabled: bool = False
    password_reset_expire_minutes: int = 30
    cookie_secure: bool = False
    field_encryption_key: str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
    field_encryption_key_id: str = "k1"
    field_encryption_previous_keys: dict[str, str] = Field(default_factory=dict)

    login_rate_limit_attempts: int = 8
    login_rate_limit_window_seconds: int = 60
    account_lockout_threshold: int = 5
    account_lockout_minutes: int = 15
    redis_url: str = ""

    frontend_url: str = "http://localhost:3000"
    cors_origins: list[str] = ["http://localhost:3000"]

    s3_endpoint_url: str = "http://localhost:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "minioadmin_change_me"
    s3_bucket_name: str = "schcms-medical-records"
    s3_region: str = "us-east-1"
    storage_backend: Literal["local", "s3"] = "local"
    s3_key_prefix: str = "clinical-documents"
    clinical_storage_dir: str = "private_storage/clinical_documents"
    clinical_max_document_bytes: int = 5 * 1024 * 1024
    analytics_reports_dir: str = "private_storage/analytics_reports"
    analytics_max_export_rows: int = 5000
    analytics_max_file_bytes: int = 10 * 1024 * 1024
    enable_scheduled_reports_worker: bool = False

    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_from_email: str = "noreply@schcms.local"
    smtp_use_tls: bool = False
    smtp_enabled: bool = False
    smtp_username: str = ""
    smtp_password: str = ""
    sms_provider: Literal["", "console", "msg91"] = ""
    sms_msg91_auth_key: str = ""
    sms_msg91_sender_id: str = ""
    sms_webhook_secret: str = ""
    sms_phone_hash_key: str = ""
    sms_template_welcome: str = ""
    sms_template_camp_registration: str = ""
    sms_template_camp_reminder: str = ""
    sms_template_camp_rescheduled: str = ""
    sms_template_camp_cancelled: str = ""
    sms_template_appointment_reminder: str = ""
    sms_template_appointment_rescheduled: str = ""
    sms_template_appointment_cancelled: str = ""
    sms_template_phone_verification: str = ""
    sms_worker_enabled: bool = False
    sms_worker_poll_interval_seconds: int = Field(default=15, gt=0)
    sms_max_attempts: int = Field(default=5, gt=0)
    sms_provider_rate_limit: int = Field(default=30, gt=0)
    sms_user_rate_limit: int = Field(default=5, gt=0)
    sms_rate_limit_window_seconds: int = Field(default=60, gt=0)
    sms_user_rate_limit_window_seconds: int = Field(default=3600, gt=0)
    sms_phone_verification_expire_minutes: int = Field(default=10, gt=0)
    sms_phone_verification_attempt_limit: int = Field(default=5, gt=0)
    push_provider: str = ""
    enable_reminder_worker: bool = False
    reminder_poll_interval_seconds: int = 60

    ai_provider: Literal["gemini", "openai", "mock"] = "gemini"
    ai_api_key: str = ""
    ai_model: str = "gemini-2.5-flash"
    ai_timeout_seconds: float = 20.0
    ai_max_input_chars: int = 2000
    ai_max_output_tokens: int = 700
    ai_rate_limit_requests: int = 12
    ai_rate_limit_window_seconds: int = 60
    ai_retention_days: int = 30

    @property
    def is_sqlite(self) -> bool:
        """Return True when configured with an SQLite driver."""
        return self.database_url.startswith("sqlite")

    @property
    def email_verification_required(self) -> bool:
        """Return True when email verification is enforced during registration/login."""
        if self.require_email_verification is not None:
            return self.require_email_verification
        return self.app_env != "development"

    @property
    def sanitized_database_target(self) -> str:
        """Return database host/name without exposing credentials."""
        parsed = urlsplit(self.database_url)
        if parsed.scheme.startswith("sqlite"):
            return parsed.scheme
        hostname = parsed.hostname or "localhost"
        port = f":{parsed.port}" if parsed.port else ""
        netloc = f"{hostname}{port}"
        return urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))

    @model_validator(mode="after")
    def _validate_non_dev_security_posture(self) -> "Settings":
        """Reject insecure default cryptographic keys in staging or production."""
        if self.app_env in ("staging", "production"):
            if (
                self.jwt_secret_key.startswith("dev-only")
                or len(self.jwt_secret_key.strip()) < 32
            ):
                raise ValueError(
                    "SCHCMS_JWT_SECRET_KEY must be a non-default secret of >= 32 characters "
                    "in staging/production."
                )
            if self.field_encryption_key == "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=":
                raise ValueError(
                    "SCHCMS_FIELD_ENCRYPTION_KEY must be replaced with a random 32-byte key "
                    "in staging/production."
                )
            if self.app_env == "production" and not self.cookie_secure:
                raise ValueError(
                    "SCHCMS_COOKIE_SECURE must be True in production environments."
                )
            if self.sms_provider == "console":
                raise ValueError(
                    "SCHCMS_SMS_PROVIDER=console is not permitted in staging/production."
                )
            if self.sms_provider == "msg91":
                required_sms_settings = {
                    "SCHCMS_SMS_MSG91_AUTH_KEY": self.sms_msg91_auth_key,
                    "SCHCMS_SMS_MSG91_SENDER_ID": self.sms_msg91_sender_id,
                    "SCHCMS_SMS_PHONE_HASH_KEY": self.sms_phone_hash_key,
                    "SCHCMS_SMS_TEMPLATE_WELCOME": self.sms_template_welcome,
                    "SCHCMS_SMS_TEMPLATE_CAMP_REGISTRATION": self.sms_template_camp_registration,
                    "SCHCMS_SMS_TEMPLATE_CAMP_REMINDER": self.sms_template_camp_reminder,
                    "SCHCMS_SMS_TEMPLATE_CAMP_RESCHEDULED": self.sms_template_camp_rescheduled,
                    "SCHCMS_SMS_TEMPLATE_CAMP_CANCELLED": self.sms_template_camp_cancelled,
                    "SCHCMS_SMS_TEMPLATE_APPOINTMENT_REMINDER": (
                        self.sms_template_appointment_reminder
                    ),
                    "SCHCMS_SMS_TEMPLATE_APPOINTMENT_RESCHEDULED": (
                        self.sms_template_appointment_rescheduled
                    ),
                    "SCHCMS_SMS_TEMPLATE_APPOINTMENT_CANCELLED": (
                        self.sms_template_appointment_cancelled
                    ),
                    "SCHCMS_SMS_TEMPLATE_PHONE_VERIFICATION": self.sms_template_phone_verification,
                }
                missing = [
                    name for name, value in required_sms_settings.items() if not value.strip()
                ]
                if missing:
                    raise ValueError(
                        "MSG91 requires configured DLT sender/template settings and phone "
                        f"hash key; missing: {', '.join(missing)}."
                    )
                if len(self.sms_phone_hash_key.encode("utf-8")) < 32:
                    raise ValueError(
                        "SCHCMS_SMS_PHONE_HASH_KEY must be at least 32 bytes in "
                        "staging/production."
                    )
            if self.sms_webhook_secret and len(self.sms_webhook_secret) < 32:
                raise ValueError(
                    "SCHCMS_SMS_WEBHOOK_SECRET must be at least 32 characters when set."
                )
        return self


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
