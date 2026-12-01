# PROJECT MASTER CONTEXT — Smart Community Health Camp Management System (PulseCamp Health)

**Audit Branch:** `audit/project-recovery` (branched cleanly from `main` at `8f888b030c36684c2b0f843d9af1faae877cba98`)  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp.git`  
**Audit Date:** 2026-11-28 (read-only code & execution audit; no feature code altered)

---

## 1. Vision & Scope
An enterprise healthcare community-outreach platform (**PulseCamp Health**) connecting **Administrators**, **Verified Doctors**, **Approved Organizers**, **Field Volunteers**, and **Patients** across community health camp planning, registration, digital QR check-in, intelligent appointment scheduling, encrypted clinical consultations/records, clinician-authored prescriptions, multi-channel notifications, a safety-guarded AI assistant, and operational analytics/reporting.

---

## 2. Verified Stack (Confirmed from Repository Files)
| Layer | Verified Technology & Version Spec | Evidence |
| :--- | :--- | :--- |
| **Frontend Framework** | Next.js `^15.3.0` (`15.5.29` built), React `^19.1.0`, TypeScript `^5.8.2` | `frontend/package.json`, `next build` |
| **Styling & UI** | Tailwind CSS `^3.4.17`, `lucide-react`, `framer-motion`, `@fontsource/*`, `recharts`, `qrcode`, `jsqr` | `frontend/package.json` |
| **3D Visuals** | `three ^0.187.0`, `@react-three/fiber ^9.8.2`, `@react-three/drei ^10.7.9` | `frontend/package.json`, `frontend/src/components/3d/` |
| **Backend Framework** | FastAPI `>=0.115.0` (`0.165.0` installed), Uvicorn `>=0.32.0`, Pydantic v2 | `backend/pyproject.toml` |
| **Database & ORM** | SQLAlchemy 2 Async (`>=2.0.35`), PostgreSQL target (`asyncpg`), local/test (`aiosqlite`) | `backend/pyproject.toml`, `backend/app/db/session.py` |
| **Migrations** | Alembic (`>=1.14.0`, 15 versions `0001`–`0015`) reading URL from `Settings` | `backend/alembic/env.py`, `backend/alembic/versions/` |
| **Authentication & Crypto** | Argon2id (`argon2-cffi`), HS256 JWT (`pyjwt`), HttpOnly refresh cookie + double-submit `X-CSRF-Token`, AES-256-GCM (`cryptography`) | `backend/app/core/security.py`, `backend/app/auth/dependencies.py` |
| **Testing & QA** | `pytest` + `pytest-asyncio` + `httpx`, `ruff`, `vitest`, `@testing-library/react`, `eslint`, `prettier` | `backend/pyproject.toml`, `frontend/package.json` |
| **Deployment / Infra** | `docker-compose.yml` (PostgreSQL 16, MinIO, Mailpit) — no production Dockerfile/Vercel config committed | `docker-compose.yml` |

---

## 3. Git State at Audit Baseline
- **Default Branch (`origin/HEAD`):** `main`
- **Audited Base Commit:** `8f888b030c36684c2b0f843d9af1faae877cba98` (`2026-11-28T19:36:14+05:30` — `Update project features`)
- **Commit History (`main`):**
  1. `8f888b0` — `Update project features`
  2. `6faa331` — `Initial commit - Smart Community Health Camp Management System`
  3. `4fe9c01` — `Initial commit - Smart Community Health Camp Management System`
- **Audit Branch Created:** `audit/project-recovery` (contains documentation commits only)

---

## 4. High-Level Architecture & Folder Structure
```text
.
├── backend/
│   ├── alembic/versions/         # 0001_auth_rbac_schema .. 0015_security_audit_hardening
│   ├── app/
│   │   ├── api/routes/           # 16 FastAPI routers mounted under /api (router.py)
│   │   ├── auth/dependencies.py  # Bearer JWT, token_version, role & approval guards, CSRF
│   │   ├── core/                 # config.py (SCHCMS_*), security.py, rate_limit.py
│   │   ├── db/                   # Async SQLAlchemy engine, Base registry
│   │   ├── middleware/           # RequestContextMiddleware (X-Request-ID, security headers)
│   │   ├── models/               # auth, user, operations, medical_record, ai_assistant, analytics
│   │   ├── schemas/              # Pydantic v2 DTOs
│   │   └── services/             # Domain services (scheduling, clinical, checkin, ai, analytics)
│   ├── scripts/                  # provision_admin.py, seed_admin_demo.py (dev demo data only)
│   └── tests/                    # 16 pytest files (38 test functions)
└── frontend/
    └── src/
        ├── app/                  # Next.js App Router (87 routes: public, auth, 5 role dashboards)
        ├── components/           # Role shells, UI primitives, 3D, analytics, AI, clinical, checkin
        ├── services/             # Typed fetch wrappers (`apiRequest` + in-memory JWT)
        ├── styles/               # design-tokens.css + globals.css
        ├── types/                # TypeScript domain contracts
        └── __tests__/            # 8 Vitest suites (26 tests with mocked service calls)
```

---

## 5. Database Models Summary (31 Domain Tables)
- **Identity & Auth (`models/user.py`, `models/auth.py`)**: `users` (`token_version`, Argon2id `password_hash`, `phone_encrypted`), `patient_profiles`, `doctor_profiles`, `organizer_profiles`, `volunteer_profiles`, `refresh_sessions`, `verification_tokens`, `auth_audit_logs`.
- **Camp & Volunteer Ops (`models/operations.py`)**: `camp_locations`, `health_camps` (dual `CampStatus` + 9-state `CampLifecycleState`), `camp_lifecycle_history`, `camp_checklist_items`, `camp_operational_issues`, `camp_issue_history`, `camp_doctor_assignments`, `camp_volunteer_assignments`, `volunteer_tasks`, `camp_registrations`, `platform_settings`.
- **QR Check-In (`models/operations.py`)**: `camp_digital_passes` (SHA-256 `token_hash` + `encrypted_qr_payload`), `camp_checkin_events`, `camp_checkin_audits`.
- **Scheduling (`models/operations.py`)**: `appointments` (`active_slot_key` unique slot guard), `doctor_availability_slots`, `doctor_weekly_availability`, `doctor_availability_exceptions`, `appointment_history`, `appointment_waitlist`.
- **Clinical & Prescriptions (`models/medical_record.py`)**: `consultations`, `vital_sign_measurements`, `medical_records`, `medical_record_versions`, `clinical_documents` (AES-256-GCM `.enc` local storage + SHA-256), `document_access_audits`, `follow_up_records`, `prescriptions`, `prescription_items`, `prescription_versions`.
- **Notifications (`models/operations.py`)**: `notifications`, `notification_preferences`, `camp_announcements`, `announcement_recipients`, `notification_deliveries`, `scheduled_reminder_jobs`.
- **AI Assistant (`models/ai_assistant.py`)**: `ai_conversations`, `ai_messages` (`content_encrypted`), `ai_usage_logs`.
- **Analytics & Reports (`models/analytics.py`)**: `analytics_reports`, `scheduled_report_configs`, `scheduled_report_runs`.

---

## 6. API Map & Server-Side RBAC
All routes mount under `/api` via `backend/app/api/router.py`:
- **Public (`No JWT`)**: `GET /api/health`, `GET /api/health/database`, `/api/auth/{register,login,verify-email,resend-verification,forgot-password,reset-password}` (CSRF double-submit enforced on `/api/auth/{refresh,logout}`).
- **Authenticated Active Any Role**: `/api/auth/me`, `/api/appointments/*` (role-scoped reads + Patient-only booking/waitlist + Staff lifecycle), `/api/camp-checkin/*` (Admin, owning Organizer, assigned Volunteer), `/api/camps/*` (Admin / Organizer / assigned staff), `/api/records/*` (Patient self / assigned Doctor), `/api/notifications*` + `/api/announcements*`, `/api/ai/*` (owner-scoped conversations, Patient-only `DOCUMENT_EXPLAIN`), `GET /api/analytics/me`, `GET /api/workspaces/{doctor,organizer,volunteer,patient}`.
- **Admin (`/api/admin/*`)**: Enforces `require_roles(UserRole.ADMIN)` + `require_active_user` across governance, verification, camps, operational issues, announcements, command analytics & exports (`report_export_service.py`), audit logs, settings.
- **Verified Doctor (`/api/doctor/*`)**: Enforces `require_verified_doctor`; manages assigned camps, schedules, consultations, vitals, medical records, encrypted file upload/download, follow-ups, prescriptions.
- **Approved Organizer (`/api/organizer/*`)**: Enforces `require_approved_organizer`; org-isolated camp ops, venue management, rosters, registrations/CSV export, QR check-in monitor, org-isolated analytics & exports.
- **Patient (`/api/patient/*`)**: Enforces `UserRole.PATIENT` + `require_active_user`; camp discovery, registration, digital QR pass, appointments, read-only history/vitals/documents/prescriptions.
- **Volunteer (`/api/volunteer/*`)**: Enforces `UserRole.VOLUNTEER` + `require_active_user`; assigned camps, shift check-in/out, tasks, QR check-in desk, assisted registration (strictly zero clinical access).

---

## 7. Verified-Complete vs Incomplete / Missing Modules
- **Verified Complete (Implemented + Tested on SQLite/Mocked Frontend)**: Authentication/RBAC, Admin/Organizer/Doctor/Patient/Volunteer portals, Camp Lifecycle Ops, Digital QR Passes & Check-In, Intelligent Scheduling & Waitlist, Encrypted Consultations/Records/Documents/Follow-ups, Structured Versioned Prescriptions, Centralized Notifications & SSE, SMS notification queue/provider interface/phone verification foundation (NOTIFY-1; local tests), Safety-Guarded AI Assistant, Operational Analytics & Safe CSV/XLSX/PDF Reporting.
- **Partial**:
  - **Public Landing & Directory (`/`, `/camps`, `/camps/[id]`)**: Displays static `DEMO_CAMP_PREVIEWS` and `"Pending Live DB"` (`public.service.ts`) instead of querying live database camps.
  - **Financial Analytics**: Intentionally omitted (`financial_analytics_available: false`) because no billing/payment schema exists.
  - **Clinical Object Storage & Notification Delivery**: Encrypted clinical documents support pluggable `local` disk and AWS SigV4 `s3` (MinIO/S3/R2) adapters (`storage_service.py`) + local-to-S3 migration script (`migrate_clinical_storage.py`). NOTIFY-1 adds console/MSG91 SMS, opt-in patient preferences, phone verification, a database-backed worker, retries and role-scoped delivery metadata. Live MSG91 delivery, DLT template approval and inbound STOP callback behavior remain **UNVERIFIED**; push remains unconfigured.
- **Missing**:
  - **Inventory Management** (medicines, equipment, camp stock tracking — 0 models/routes/pages).
  - **English / Kannada Localization (i18n)** (English UI only; no translation files or language switcher).
- **UNVERIFIED Areas**: Live PostgreSQL 16 & Redis 7 execution in Docker/CI, live MinIO/S3 integration, live Gemini/OpenAI HTTP inference, live SMTP/SMS/push delivery, `pip-audit` Python CVE scan, live browser E2E flows, and screen-reader accessibility testing.

---

## 8. Confirmed Defects, Technical Debt & Security Risks
1. **PostgreSQL CI Baseline Issues / Redis UNVERIFIED**: SQLite backend suite passes (`61 passed, 2 skipped`). The SMS two-worker `SKIP LOCKED` test passes against local PostgreSQL 16 in an isolated test database. The full PostgreSQL suite currently reports `20 failed, 42 passed, 1 skipped`; failures include existing encrypted QR payload `bytes`/`TEXT` mismatch, migration-vs-model unique-index drift, and a health test assuming SQLite. Redis live integration remains **UNVERIFIED** without `SCHCMS_TEST_REDIS_URL`; GitHub Actions has not run for this unpushed branch.
2. **Analytics Reports Local Disk Storage (`report_export_service.py`)**: Clinical `.enc` documents now support S3/MinIO/R2 via `storage_service.py`; analytics report exports still write to local `analytics_reports_dir`.
3. **Public Pages Serve Static Demo Data (`public.service.ts`)**: `/` and `/camps` do not show live camps created by organizers/admins.
4. **Missing Inventory & English/Kannada i18n**: Explicitly requested capabilities absent from codebase.
5. **Multi-Worker Coordination (Stage OPS-2b)**: Rate limiting (`rate_limit.py`), distributed locks (`core/locks.py`), and SSE pub/sub (`realtime_service.py`) now support Redis (`SCHCMS_REDIS_URL`), falling back to in-memory only for dev/tests; PostgreSQL row locks & unique constraints remain the source of truth.
6. **Hardcoded Dev Credential Defaults (`config.py`, `docker-compose.yml`, `seed_admin_demo.py`)**: Safe when `app_env in ("staging", "production")` fails startup check, risky if misdeployed with `app_env=development`.
7. **Frontend Tests Rely on Mocks Only**: Zero integration/E2E coverage on `/auth/*`, public pages, or main Admin/Organizer/Volunteer dashboards.
8. **Transitive `npm audit` Advisory (`postcss <= 8.5.22`)**: 1 high, 1 moderate severity via `next@15.5.29` (requires breaking Next 16 upgrade).
9. **Duplicated Route Boilerplate & Empty Stubs**: Notification routes duplicated across 5 portal routers + `notifications.py`; unused package stubs in `backend/app/modules/`, `backend/app/utils/`, `frontend/src/modules/`; unused `RefreshCw` warning in `PatientSchedulingWorkspace.tsx:15`.

---

## 9. Test & Build Status (Stage NOTIFY-1 on `feature/sms-notifications`)
| Command | Result | Details |
| :--- | :--- | :--- |
| `ruff check backend` | **PASSED** (`exit 0`) | `All checks passed!` |
| `pytest backend\tests -q` (SQLite fixtures) | **PASSED** (`exit 0`) | `61 passed, 2 skipped` |
| `pytest backend\tests\test_sms_worker.py::test_postgres_workers_do_not_send_the_same_delivery_twice -q` | **PASSED** (`exit 0`) | `1 passed` against local PostgreSQL 16, isolated `schcms_sms_worker_test` database |
| `pytest backend\tests -q` (PostgreSQL 16) | **FAILED** (`exit 1`) | `20 failed, 42 passed, 1 skipped`; existing suite defects include encrypted QR `bytes` stored against `TEXT`, migration/model unique-index drift, and SQLite-only health assertion. SMS concurrency case passes separately. |
| `npm --prefix frontend run format:check` | **PASSED** (`exit 0`) | All matched files use Prettier code style |
| `npm --prefix frontend run lint` | **PASSED** (`exit 0`) | Zero errors; pre-existing unused `RefreshCw` warning in `PatientSchedulingWorkspace.tsx:15` |
| `npm --prefix frontend run typecheck` | **PASSED** (`exit 0`) | Zero TypeScript errors |
| `npm --prefix frontend run test -- --maxWorkers=1` | **PASSED** (`exit 0`) | `16` test files, `44` tests passed |
| `npm --prefix frontend run build` | **PASSED** (`exit 0`) | Production build succeeded; `/dashboard/patient/notifications` first-load JS `179 kB`, `/dashboard/admin/notifications` `180 kB` |
| GitHub Actions for this branch | **UNVERIFIED** | Branch is local/unpushed; `.github/workflows/ci.yml` now includes `feature/**` pushes and PostgreSQL concurrency test runs in the full test job. |

---

## 10. Environment Requirements & Design System (NOTIFY-1 on `feature/sms-notifications`)
- **Security & Reliability Hardening (`Stage OPS-2b`)**:
  - **Pluggable Storage (`backend/app/services/storage_service.py`, `backend/scripts/migrate_clinical_storage.py`)**: `DocumentStorageBackend` with `LocalDiskStorageAdapter` (`SCHCMS_STORAGE_BACKEND=local`) and SigV4 `S3CompatibleStorageAdapter` (`SCHCMS_STORAGE_BACKEND=s3` for MinIO/S3/R2), preserving AES-256-GCM encryption, RBAC, and `DocumentAccessAudit`; upload validation rejects executables (`MZ`, `\x7fELF`, `#!`), polyglots (`<?xml`, `<?php`, `<svg`, `<script`), MIME mismatches, and oversized files (`413`).
  - **Redis Multi-Worker Backends (`backend/app/core/rate_limit.py`, `backend/app/core/locks.py`, `backend/app/services/realtime_service.py`)**: Redis sorted-set sliding-window rate limiter, `SET NX PX` + Lua distributed locks, and Redis Pub/Sub SSE broker selected via `SCHCMS_REDIS_URL` (keeping in-memory versions for tests/dev and PostgreSQL row locks/constraints as source of truth). `.github/workflows/ci.yml` includes `redis:7-alpine` + `postgres:16-alpine`.
  - **Auth & Key-Versioned Encryption (`backend/app/core/security.py`, `backend/scripts/rotate_encryption_keys.py`, `docs/KEY_ROTATION.md`)**: Per-IP and per-account login rate limits, DB lockout, single-use email verification/reset tokens, refresh rotation (`REFRESH_ROTATED`) + replay family revocation (`REFRESH_REPLAY_DETECTED`), double-submit CSRF on cookie endpoints, `ENC1:<key_id>:` ciphertext versioning with batch re-encryption, and `scrub_phi_for_external_llm` before external AI calls.
- **SMS Notifications (`Stage NOTIFY-1`, `backend/app/services/sms_provider.py`, `sms_service.py`, `backend/app/workers/sms_worker.py`, `0018_sms_delivery_phone_verification.py`)**:
  - Provider interface supports privacy-minimal console delivery in development/tests and MSG91 Flow configured through environment variables; a WhatsApp interface slot exists without an implementation. MSG91 is selected for India DLT sender/template requirements.
  - Patient welcome and camp registration/schedule messages plus camp/appointment 24-hour and 2-hour reminders use fixed templates with scheduling-only placeholders. SMS appointment reminders use dedicated `SMS_APPT_REMINDER_*` queue keys so delivery does not consume existing in-app/email reminder jobs.
  - Patient SMS/reminder preferences default off; reminder opt-in requires existing privacy consent and phone verification. Verification challenges are single-use, expiring, attempt-limited keyed hashes. Queue sends use database row locks/`SKIP LOCKED`, shared database rate limits, retry backoff, dead-letter status, encrypted-at-rest phone numbers and masked delivery metadata.
  - Setup, exact template strings and India DLT operator steps are in [`docs/NOTIFICATIONS.md`](docs/NOTIFICATIONS.md); the local worker command is documented in [`RUN_LOCAL.md`](RUN_LOCAL.md). The PostgreSQL two-worker concurrency test passed locally; GitHub Actions, live MSG91 credentials, DLT approval, production delivery, and provider STOP callback integration remain **UNVERIFIED**.
- **Env Templates & Local Runbook (`RUN_LOCAL.md`, `LOCAL_SETUP_GUIDE.md`)**: Committed `backend/.env.example`, `frontend/.env.example`, `backend/scripts/generate_secrets.py`, `backend/scripts/seed_dev.py`, `0016`–`0018`, and Windows setup guides.
- **Backend Env Variables (`SCHCMS_*`, values omitted)**: `SCHCMS_DATABASE_URL`, `SCHCMS_JWT_SECRET_KEY`, `SCHCMS_FIELD_ENCRYPTION_KEY`, `SCHCMS_COOKIE_SECURE`, `SCHCMS_CORS_ORIGINS`, `SCHCMS_STORAGE_BACKEND`, `SCHCMS_S3_*`, `SCHCMS_REDIS_URL`, `SCHCMS_SMS_PROVIDER`, `SCHCMS_SMS_MSG91_*`, `SCHCMS_SMS_TEMPLATE_*`, `SCHCMS_SMS_PHONE_HASH_KEY`, `SCHCMS_SMS_WORKER_*`, SMS rate/verification settings, `SCHCMS_CLINICAL_STORAGE_DIR`, `SCHCMS_ANALYTICS_REPORTS_DIR`, `SCHCMS_AI_PROVIDER`, `SCHCMS_AI_API_KEY`, `SCHCMS_AI_MODEL`.
- **Frontend Env Variables**: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME`, `BACKEND_API_ORIGIN`.
- **Design System (`frontend/tailwind.config.ts`, `frontend/src/styles/design-tokens.css`, `frontend/src/styles/globals.css`)**:
  - **Base & Accent Tokens**: Midnight `#080D18`, Obsidian `#0D1626`, Surface `#111E30`, Surface-Elevated `#17283C`, Electric Blue `#2563EB`, Neon Cyan `#00D9FF`, Ink Primary `#F4F8FF`, Ink Secondary `#A6B5C9`, Ink Muted `#8B9BB4`; Accents: Amber `#FFB020`, Coral `#FF6B5B`, Mint `#2DD4A0`, Violet `#8B5CF6`, Magenta `#E879F9` (Tailwind colors, gradients, and role glow shadows).
  - **Aurora + Community Grid Background (`frontend/src/components/layout/AmbientBackground.tsx`, `AuroraGridCanvas.tsx`)**: One shared fixed WebGL background (`next/dynamic({ ssr: false })`, `4.3 kB` gzipped / `10.9 kB` raw async chunk), rendering flowing adjacent-hue aurora curtains with film grain, vignette, and a 20-node parallax community grid.
  - **Clean Gradients & Primitives (`frontend/src/components/ui/`)**: Display headings (`HeroSection`, `SectionHeading`, auth headings) and `.glass-border-aurora` use adjacent spectrum stops with zero muddy midpoints; primary CTAs (`GlowButton`, `Navbar`) use WCAG AA `#1D4ED8 -> #6D28D9 -> #A21CAF`.
  - **Per-Role Accent Tokens & Semantic Status**: Admin `violet`, Doctor `cyan`, Patient `mint`, Organizer `amber`, Volunteer `coral`.
  - **Shared 3D Foundation & Landing Earth Globe (`Scene3DShell.tsx`, `FloatingGlassClinicScene.tsx`, `LandingEarthGlobe.tsx`)**: Dynamic `next/dynamic({ ssr: false })` loader over `@react-three/fiber` + `@react-three/drei`, `dpr` capped at `[1, 2]`, `shadows="percentage"`, chamfered glass clinic, and `LandingEarthGlobe` with `frontend/public/images/globe/earth-*.webp` textures and static fallback.
  - **Camp Command Center (`frontend/src/components/command-center/`)**:
    - **Stage UI-2 (`/dashboard/admin`, `/dashboard/organizer`)**: `CommandCenterShell` (`violet` / `amber`), `ZoneRail`, `FloatingStatCard`, `DetailPanelCard`, `SegmentedBar`, `StatusToggle` (read-only unless authorized role + camp lifecycle allow mutation), and procedural isometric `CampSiteScene3D` across 5 zones.
    - **Stage UI-3 (`/dashboard/patient` & `/dashboard/patient/passes`)**: Simplified patient Command Center (`roleAccent="mint"`, `buildPatientCommandZones`) showing only the signed-in patient's registered camp, auto-selected next journey step, 3 floating stat cards, and Detail Panel. `/dashboard/patient/passes` upgrades `DigitalPassCard.tsx` with `TiltCard` flip pass, while all data-heavy subpages stay flat in `GlassCard` (`PATIENT_SUBPAGES_WITH_3D: []`).
    - **Stage UI-4 & UI-5 (`/dashboard/doctor`)**: Doctor Command Center (`roleAccent="cyan"`, `buildDoctorCommandZones`) centered on the consultation room (`initialZone="consultation"`), displaying real today's queue, current patient, waiting count, and `verification_status` enforcement. Recharts `DoctorWorkloadChart` is code-split via `next/dynamic({ ssr: false })` (`128.0 kB` gzipped async), reducing `/dashboard/doctor` First Load JS from `321 kB` to `192 kB`. Doctor clinical subpages remain flat (`DOCTOR_SUBPAGES_WITH_3D: []`).
    - **Stage UI-5 (`/dashboard/volunteer`)**: Volunteer Command Center (`roleAccent="coral"`, `buildVolunteerCommandZones`) highlighting the volunteer's assigned camp station zone, real active tasks, live check-in desk counts, and aggregate queue totals (`fetchCheckinOverview`), defaulting to `CampSite2DFallback` on mobile and low-end devices. Subpages (`checkin`, `tasks`, `attendance`, `profile`, `registration-assistance`, `assignments`, `schedule`, `camp-info`) use flat `GlassCard` styling with `min-h-[44px]` touch targets, high contrast, untouched QR/camera behavior, and zero 3D/tilt (`VOLUNTEER_SUBPAGES_WITH_3D: []`).

---

## 11. Recommended Next Task
1. **Run GitHub Actions CI (or local Docker PostgreSQL 16)** to verify live PostgreSQL 16 execution of `.github/workflows/ci.yml`, `0001`–`0017`, and `SCHCMS_TEST_DATABASE_URL`, then scope **Medicine/Supply Inventory** or **English/Kannada i18n** depending on release priority.
