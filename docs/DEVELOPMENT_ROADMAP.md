# DEVELOPMENT ROADMAP — Audit Recovery & Production Readiness

**Source Branch:** `audit/project-recovery` (audited against `main` @ `8f888b0`)  
**Rule:** Statuses reflect code-verified facts and executed test outputs only.

---

## 1. Completed Modules (Code + Automated Tests Passing)
| Module | Verification Evidence |
| :--- | :--- |
| **Auth, Session Rotation & Security Hardening** | `backend/app/api/routes/auth.py`, `core/security.py`, `auth/dependencies.py`, `0015_security_audit_hardening.py`; verified by `test_auth_rbac.py` + `test_security_performance_audit.py` |
| **RBAC & Object Ownership Enforcement (5 Roles)** | Server-side guards (`require_roles`, `require_verified_doctor`, `require_approved_organizer`, `require_active_user`) + 118 `record_audit()` calls verified across `test_*` |
| **Camp Governance & Operations Lifecycle** | `backend/app/api/routes/camp_operations.py`, `services/camp_operations_service.py`, `CampOperationsWorkspace.tsx`; verified by `test_advanced_camp_operations.py` |
| **Digital QR Passes & Check-In Queue** | `backend/app/api/routes/camp_checkin.py`, `services/checkin_service.py`, `CampCheckinWorkspace.tsx`, `DigitalPassCard.tsx`; verified by `test_qr_checkin.py` & `qr-checkin.test.tsx` |
| **Intelligent Scheduling & Waitlists** | `backend/app/api/routes/appointments.py`, `services/scheduling_service.py`, `*ScheduleWorkspace.tsx`; verified by `test_advanced_scheduling.py` & `scheduling.test.tsx` |
| **Encrypted Consultations, Records, Docs & Follow-Ups** | `backend/app/services/clinical_service.py`, `models/medical_record.py`, `clinical/*Panel.tsx`; verified by `test_advanced_clinical.py` & `clinical.test.tsx` |
| **Clinician Prescriptions & Safety Printing** | `backend/app/services/prescription_service.py`, `PrescriptionPrintDocument.tsx`; verified by `test_advanced_prescriptions.py` & `prescriptions.test.tsx` |
| **Centralized Notifications & SSE Inbox** | `backend/app/api/routes/notifications.py`, `services/communication_service.py`, `NotificationCenterWorkspace.tsx`; verified by `test_advanced_notifications.py` & `notifications.test.tsx` |
| **Safety-Guarded AI Healthcare Assistant** | `backend/app/api/routes/ai_assistant.py`, `services/ai_safety.py`, `AIAssistantWorkspace.tsx`; verified by `test_ai_assistant.py` & `ai-assistant.test.tsx` |
| **Operational Analytics & CSV/XLSX/PDF Reports** | `backend/app/api/routes/analytics.py`, `services/analytics_service.py`, `report_export_service.py`, `AnalyticsCommandCenter.tsx`; verified by `test_analytics_reporting.py` & `analytics.test.tsx` |
| **Frontend Accessibility & Error Boundaries** | `SiteChrome.tsx`, `Dialog.tsx`, `Tabs.tsx`, `design-tokens.css`, `*error.tsx`; verified by `audit-a11y.test.tsx` & `next build` |

---

## 2. Partial Modules (Working Core, Gaps Identified)
| Area | What Works | Remaining Gap & Evidence |
| :--- | :--- | :--- |
| **Public Landing & Camp Directory (`/`, `/camps`)** | Health status check (`/api/health`), responsive 3D/filter UI | Uses static `DEMO_CAMP_PREVIEWS` & `"Pending Live DB"` (`frontend/src/services/public.service.ts`, `ImpactStatsSection.tsx`) — needs public read-only API |
| **Encrypted Document Storage** | AES-256-GCM encryption + MIME magic-byte checks + HTTP `413` size cap | Writes `.enc` to local `private_storage/` (`clinical_service.py`) instead of S3/MinIO despite `config.py` / `docker-compose.yml` S3 config |
| **Multi-Channel Notifications** | DB ledger, in-app SSE stream, preference enforcement | External SMTP/SMS/Push live providers unconfigured & unverified (`config.py:68-75`) |
| **Analytics Coverage** | 10+ SQL metrics domains + k-anonymity `<5` | Financial Analytics omitted (no billing/payment tables in schema) |
| **Multi-Worker Scale Safety** | Per-process asyncio locks & in-memory rate limiter | Needs Redis-backed rate limiting, SSE pub/sub, and PostgreSQL row locks (`SELECT ... FOR UPDATE`) for >1 worker |

---

## 3. Pending / Missing Features
| Feature | Priority | Current State & Required Work |
| :--- | :--- | :--- |
| **Inventory Management (Medicines & Camp Supplies)** | High | **Missing** — Add DB schema, Alembic migration, organizer/doctor/admin APIs, stock alerts, and dashboard UI |
| **English / Kannada Localization (`en` / `kn`)** | High | **Missing** — Add i18n framework (`next-intl` or typed dictionary provider), Kannada locale files, and persistent language toggle |
| **Public Camp Discovery Endpoint** | Medium | Add unauthenticated `GET /api/public/overview` & `/api/public/camps` and connect `public.service.ts` |
| **S3 / MinIO Adapter for Clinical Docs & Exports** | Medium | Implement S3 client behind storage abstraction in `clinical_service.py` & `report_export_service.py` |
| **Frontend End-to-End Integration Suite (Playwright)** | Medium | Cover `/auth/*`, `/` directory, and full browser flows against live FastAPI + DB |
| **Code Hygiene & Cleanup** | Low | Remove empty `backend/app/modules/`, `backend/app/utils/`, `frontend/src/modules/`; consolidate duplicated per-role notification routes; clean unused `RefreshCw` import |

---

## 4. Blocked / Unverified Infrastructure Gates
| Gate | Status | Reason / Blocker |
| :--- | :--- | :--- |
| **PostgreSQL 16 Migration & Concurrency Test** | **UNVERIFIED / BLOCKED LOCALLY** | No `psql`, `pg_isready`, or Docker daemon installed in local Windows environment; migrations/tests ran on SQLite only (`74` `compare_metadata` diffs observed on SQLite) |
| **Live External AI Provider (`gemini` / `openai`)** | **UNVERIFIED** | `SCHCMS_AI_API_KEY` empty locally; fallback and mocked provider paths only verified |
| **Python Dependency CVE Audit (`pip-audit`)** | **UNVERIFIED** | `pip-audit` CLI not installed in `.venv` |
| **Next.js `postcss` Dependency Upgrade** | **BLOCKED (Breaking Upgrade)** | `npm audit --omit=dev` flags 2 transitive advisories in `postcss <= 8.5.22` requiring `next@16.4.6` major upgrade |
| **Formal WCAG 2.2 AA & Security Compliance Sign-Off** | **UNVERIFIED** | Manual screen-reader audit, penetration test, and KMS key-rotation strategy required before clinical production launch |
