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
- **Verified Complete (Implemented + Tested on SQLite/Mocked Frontend)**: Authentication/RBAC, Admin/Organizer/Doctor/Patient/Volunteer portals, Camp Lifecycle Ops, Digital QR Passes & Check-In, Intelligent Scheduling & Waitlist, Encrypted Consultations/Records/Documents/Follow-ups, Structured Versioned Prescriptions, Centralized Notifications & SSE, Safety-Guarded AI Assistant, Operational Analytics & Safe CSV/XLSX/PDF Reporting.
- **Partial**:
  - **Public Landing & Directory (`/`, `/camps`, `/camps/[id]`)**: Displays static `DEMO_CAMP_PREVIEWS` and `"Pending Live DB"` (`public.service.ts`) instead of querying live database camps.
  - **Financial Analytics**: Intentionally omitted (`financial_analytics_available: false`) because no billing/payment schema exists.
  - **Clinical Object Storage & Notification Delivery**: Encrypted files write to local disk (`clinical_storage_dir`) rather than configured MinIO/S3 (`config.py`); email/SMS/push adapters use mock/unconfigured defaults.
- **Missing**:
  - **Inventory Management** (medicines, equipment, camp stock tracking — 0 models/routes/pages).
  - **English / Kannada Localization (i18n)** (English UI only; no translation files or language switcher).
- **UNVERIFIED Areas**: Live PostgreSQL 16 execution/concurrency, live Gemini/OpenAI HTTP inference, live SMTP/SMS/push delivery, `pip-audit` Python CVE scan, live browser E2E flows, and screen-reader accessibility testing.

---

## 8. Confirmed Defects, Technical Debt & Security Risks
1. **PostgreSQL Live Server UNVERIFIED + Migration Drift Reconciled (`0016` & `0017`)**: `alembic upgrade head` (`0001`–`0017`) passes from an empty SQLite database (`test_alembic_upgrade_head_empty_db_no_drift`) and compiles cleanly via PostgreSQL offline DDL (`--sql`). `0016` reconciled 6 missing FKs and 18 missing ORM indexes, and `0017_reconcile_timestamp_server_defaults.py` reconciled `server_default=sa.func.now()` on `created_at` and `updated_at` across 10 tables from `0010`–`0012` uncovered by running pytest via Alembic instead of `Base.metadata.create_all`. Live `docker compose up -d` and live PostgreSQL 16 execution (`SCHCMS_TEST_DATABASE_URL=postgresql+asyncpg://...`) remain **UNVERIFIED** on the build host (Docker Desktop and PostgreSQL 16 are not installed locally).
2. **S3/MinIO Unused vs Ephemeral Disk Risk (`clinical_service.py`)**: Configured in `config.py` & `docker-compose.yml` but clinical `.enc` files save to local `private_storage/` only.
3. **Public Pages Serve Static Demo Data (`public.service.ts`)**: `/` and `/camps` do not show live camps created by organizers/admins.
4. **Missing Inventory & English/Kannada i18n**: Explicitly requested capabilities absent from codebase.
5. **Single-Process In-Memory Concurrency & Rate Limits**: `SlidingWindowRateLimiter`, `_CAMP_CAPACITY_LOCKS`, `_SLOT_BOOKING_LOCKS`, `_REG_CHECKIN_LOCKS`, and SSE `notification_broker` cannot coordinate across multiple Uvicorn workers.
6. **Hardcoded Dev Credential Defaults (`config.py`, `docker-compose.yml`, `seed_admin_demo.py`)**: Safe when `app_env in ("staging", "production")` fails startup check, risky if misdeployed with `app_env=development`.
7. **Frontend Tests Rely on Mocks Only**: Zero integration/E2E coverage on `/auth/*`, public pages, or main Admin/Organizer/Volunteer dashboards.
8. **Transitive `npm audit` Advisory (`postcss <= 8.5.22`)**: 1 high, 1 moderate severity via `next@15.5.29` (requires breaking Next 16 upgrade).
9. **Duplicated Route Boilerplate & Empty Stubs**: Notification routes duplicated across 5 portal routers + `notifications.py`; unused package stubs in `backend/app/modules/`, `backend/app/utils/`, `frontend/src/modules/`; unused `RefreshCw` warning in `PatientSchedulingWorkspace.tsx:15`.

---

## 9. Test & Build Status (Updated Stage OPS-2a on `ops/ci-postgres`)
| Command | Result | Details |
| :--- | :--- | :--- |
| `.\backend\.venv\Scripts\ruff.exe check backend` | **PASSED** (`exit 0`) | `All checks passed!` |
| `.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_migrations_and_postgres.py -v` | **PASSED** (`exit 0`) | `3 passed in 15.12s` (`compare_server_default=True`, `compare_type=True`, race assertions + PG lock-bypass counters); full 41-test suite passed prior to `compare_server_default` filter tweak; live PostgreSQL 16 **UNVERIFIED** locally |
| PostgreSQL 16 Offline DDL (`alembic upgrade head --sql`) | **PASSED** (`exit 0`) | `0001`–`0017` generated cleanly under `PostgresqlImpl` |
| `npm --prefix frontend run format:check` | **PASSED** (`exit 0`) | `All matched files use Prettier code style!` |
| `npm --prefix frontend run lint` | **PASSED** (`exit 0`) | Zero errors, 1 pre-existing warning (`PatientSchedulingWorkspace.tsx:15`) |
| `npm --prefix frontend run typecheck` | **PASSED** (`exit 0`) | Zero TypeScript errors |
| `npm --prefix frontend run test` | **PASSED** (`exit 0`) | `Test Files 13 passed (13)`, `Tests 38 passed (38)` (mocked services) |
| `npm --prefix frontend run build` | **PASSED** (`exit 0`) | Next.js `15.5.29` compiled `88` routes cleanly |

---

## 10. Environment Requirements & Design System (Updated Stage OPS-2a)
- **PostgreSQL Verification & CI Pipeline (`Stage OPS-2a`)**:
  - `backend/tests/conftest.py` replaces prior `sqlite+aiosqlite:///:memory:` + `Base.metadata.create_all` fixtures with session-scoped `alembic upgrade head` schema initialization supporting SQLite (default, copied per test with `PRAGMA foreign_keys=ON`) or PostgreSQL via `SCHCMS_TEST_DATABASE_URL` (`postgresql+asyncpg://...`, truncating tables between tests).
  - `backend/tests/test_migrations_and_postgres.py` adds `test_alembic_upgrade_head_empty_db_no_drift` (with both `compare_type=True` and `compare_server_default=True`), `test_concurrent_camp_capacity_row_locking_race` (`2/4` succeed, `2` return `409`, asserts 4 Python-lock bypasses on PostgreSQL to exercise `SELECT ... FOR UPDATE OF health_camps`), and `test_concurrent_slot_booking_db_uniqueness_race` (`1/3` succeed, `2` return `409`, asserts 3 Python-lock bypasses on PostgreSQL to exercise `UNIQUE(active_slot_key)`).
  - `.github/workflows/ci.yml` runs on `push` (`main`, `master`, `ops/**`, `ui/**`) and `pull_request` with a `postgres:16-alpine` service container and ephemeral throwaway test secrets (`backend`: `ruff`, `alembic upgrade head`, `pytest`; `frontend`: `format:check`, `lint`, `typecheck`, `test`, `build`), with a CI status badge added to `README.md`.
  - `backend/alembic/versions/0017_reconcile_timestamp_server_defaults.py` adds missing `server_default=sa.func.now()` on `created_at` and `updated_at` across 10 tables (`0010`–`0012`).
- **Env Templates & Local Runbook (`RUN_LOCAL.md`)**: Committed `backend/.env.example`, `frontend/.env.example`, `backend/scripts/generate_secrets.py` (JWT secret + 32-byte URL-safe Base64 AES-256-GCM key), `backend/scripts/seed_dev.py` (5 fictional dev accounts across all roles + 1 sample camp, blocked in `staging`/`production`), `0016_reconcile_fk_and_index_drift.py`, and Windows PowerShell guide `RUN_LOCAL.md`.
- **Backend Env Variables (`SCHCMS_*`, values omitted)**: `SCHCMS_DATABASE_URL`, `SCHCMS_JWT_SECRET_KEY`, `SCHCMS_FIELD_ENCRYPTION_KEY`, `SCHCMS_COOKIE_SECURE`, `SCHCMS_CORS_ORIGINS`, `SCHCMS_CLINICAL_STORAGE_DIR`, `SCHCMS_ANALYTICS_REPORTS_DIR`, `SCHCMS_AI_PROVIDER`, `SCHCMS_AI_API_KEY`, `SCHCMS_AI_MODEL`.
- **Frontend Env Variables**: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_NAME`.
- **Design System (`frontend/tailwind.config.ts`, `frontend/src/styles/design-tokens.css`, `frontend/src/styles/globals.css`)**:
  - **Base & Accent Tokens**: Midnight `#080D18`, Obsidian `#0D1626`, Surface `#111E30`, Surface-Elevated `#17283C`, Electric Blue `#2563EB`, Neon Cyan `#00D9FF`, Ink Primary `#F4F8FF`, Ink Secondary `#A6B5C9`, Ink Muted `#8B9BB4`; Accents: Amber `#FFB020`, Coral `#FF6B5B`, Mint `#2DD4A0`, Violet `#8B5CF6`, Magenta `#E879F9` (Tailwind colors, gradients, and role glow shadows).
  - **Aurora + Community Grid Background (`frontend/src/components/layout/AmbientBackground.tsx`, `AuroraGridCanvas.tsx`)**: One shared fixed WebGL background (`next/dynamic({ ssr: false })`, **`4.3 kB` gzipped / `10.9 kB` raw** async chunk, zero extra dependencies), rendering flowing adjacent-hue aurora curtains (cyan, mint, violet, magenta, and warm coral on `#camps`) with film grain and vignette plus a `20`-node parallax community grid with thin edges and `7` travelling light pulses (`12` nodes / `4` pulses on mobile). Capped DPR (`<= 1.5`), pauses when hidden/offscreen, falls back to static CSS aurora + telemetry grid on `no-WebGL`, `low-end`, `saveData`, and `prefers-reduced-motion`. Shifts subtly across landing sections (`#about` violet, `#services` mint, `#camps` coral), powers `/auth/login` & `/auth/register` cleanly (removing redundant auth `Scene3DShell` canvases), and runs in a calmer, dimmed scrimmed mode (`intensity = 0.24`, `bg-midnight/65` shell veil) across `/dashboard/*` portals.
  - **Clean Gradients & Primitives (`frontend/src/components/ui/`)**: Display headings (`HeroSection`, `SectionHeading`, auth headings) and `.glass-border-aurora` use adjacent spectrum stops with zero muddy midpoints; primary CTAs (`GlowButton`, `Navbar`) use WCAG AA `#1D4ED8 -> #6D28D9 -> #A21CAF`. `GlassCard`, `TiltCard`, `SectionHeading`, and `frontend/src/app/icon.svg`.
  - **Per-Role Accent Tokens & Semantic Status**: Admin `violet`, Doctor `cyan`, Patient `mint`, Organizer `amber`, Volunteer `coral`. Semantic status tokens standardized to Mint (`good`/`checked-in`), Amber (`pending`/`busy`), Coral (`problem`/`alert`), and Cyan (`info`).
  - **Shared 3D Foundation (`frontend/src/components/3d/Scene3DShell.tsx`, `FloatingGlassClinicScene.tsx`)**: Dynamic `next/dynamic({ ssr: false })` loader over `@react-three/fiber` + `@react-three/drei` (async chunk `281.3 kB` gzipped / `1,039.0 kB` raw; `STATIC_ROUTES_REFERENCING_THREE_INITIAL: []`), `dpr` capped at `[1, 2]`, `shadows="percentage"`. `FloatingGlassClinicScene` uses procedural chamfered glass pavilions (`createChamferedBoxGeometry`), additive cyan/violet Fresnel shader shells (`createFresnelGlassMaterial`) + clean `EdgesGeometry` seams (no raw wireframes), warm interior atrium + golden window ribbons + mint-framed entrance, luminous brushed canopy roof with mint cross beacon, thin reflective hover deck, and exterior dual orbital telemetry tracks (`r = 1.74` / `1.86`), with static CSS / `CampSite2DFallback` fallbacks preserved.
  - **Camp Command Center (`frontend/src/components/command-center/`)**:
    - **Stage UI-2 (`/dashboard/admin`, `/dashboard/organizer`)**: `CommandCenterShell`, `ZoneRail`, `FloatingStatCard`, `DetailPanelCard`, `SegmentedBar`, `StatusToggle` (read-only unless authorized role + camp lifecycle allow mutation), and procedural isometric `CampSiteScene3D` across 5 zones.
    - **Stage UI-3 (`/dashboard/patient` & `/dashboard/patient/passes`)**: Simplified patient Command Center on `/dashboard/patient` (`buildPatientCommandZones`) showing only the signed-in patient's registered camp, auto-selected next journey step, 3 floating stat cards (Next Appointment, Registration Status, Unread Notifications), and Detail Panel (appointment details, camp location/timing, and What-to-Bring checklist). `/dashboard/patient/passes` upgrades `DigitalPassCard.tsx` with an accessible `TiltCard` Front/Back flip pass (`prefers-reduced-motion` & touch-safe), while all patient data-heavy pages (`appointments`, `records`, `prescriptions`, `notifications`, `profile`, `settings`) stay flat in `GlassCard` with zero 3D chunks (`PATIENT_SUBPAGES_WITH_3D: []`).
    - **Stage UI-4 (`/dashboard/doctor`)**: Doctor Command Center (`buildDoctorCommandZones`) centered on the physician's consultation room (`initialZone="consultation"`), displaying real today's queue, current patient (name and appointment details only), waiting count, and `verification_status` enforcement (restricted clinical actions stay disabled with clear explanation until `APPROVED`). Doctor clinical subpages (`consultations`, `records`, `prescriptions`, `appointments`, `patients`, `camps`, `availability`, `profile`, `settings`) stay flat in `GlassCard`/`bg-obsidian/75` with zero 3D/tilt/motion on clinical data (`DOCTOR_SUBPAGES_WITH_3D: []`).

---

## 11. Recommended Next Task
1. **Run GitHub Actions CI (or local Docker PostgreSQL 16)** to verify live PostgreSQL 16 execution of `.github/workflows/ci.yml`, `0001`–`0017`, and `SCHCMS_TEST_DATABASE_URL`, then scope **Medicine/Supply Inventory** or **English/Kannada i18n** depending on release priority.
