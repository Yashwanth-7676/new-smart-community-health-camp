# PulseCamp Health — Stage TEST-1 E2E & Accessibility Test Report

**Branch:** `test/e2e`  
**Execution Date:** 2026-11-30  
**Scope:** End-to-end browser workflows, RBAC & negative security controls, and `axe-core` WCAG 2.1 A/AA accessibility audits against a live local backend (`start_e2e_backend.py` + Alembic `0001`–`0019_sms_delivery` + seeded fictional data) and Next.js frontend (`http://localhost:3000`).  
**Constraint Compliance:** Zero application feature or UI code was modified beyond real accessibility fixes (`Toast.tsx`, `Footer.tsx`). No tests were weakened or skipped to force passes.

---

## 1. What Was Tested

### A. Playwright E2E Functional Suite (`frontend/e2e/`)
- **5-Role Authentication & Landing (`auth-rbac.spec.ts`)**: UI login and logout for `ADMIN`, `ORGANIZER`, `DOCTOR`, `VOLUNTEER`, and `PATIENT`, verifying landing on `/dashboard/{role}` and clean sign-out redirect to `/auth/login`.
- **Negative RBAC & API Authorization (`auth-rbac.spec.ts`)**:
  - Patient visiting `/dashboard/admin` and `/dashboard/doctor` is blocked/redirected away from privileged routes.
  - Patient A attempting IDOR read (`GET /api/patient/medical-records/{recordIdB}`) on Patient B's encrypted medical record receives `403` or `404`.
- **Rate Limiting (`z-rate-limit.spec.ts`)**: Repeated wrong-password login attempts trigger HTTP `429` and display the rate-limit/lockout error banner.
- **Multi-Role Healthcare Workflows (`workflows.spec.ts`)**:
  - **Organizer**: Creates `[E2E] Community Outreach Drive` at `/dashboard/organizer/camps/new` and sees it listed under `/dashboard/organizer/camps`.
  - **Patient**: Registers for `[E2E] Wellness Screening Camp`, verifies `[E2E] Full Capacity Camp` rejects registration as `Full`, and opens `/dashboard/patient/passes` to see the generated `PASS-*` Digital QR Pass.
  - **Volunteer**: Retrieves Patient A's active pass token via `GET /api/patient/registrations/{id}/pass` and checks Patient A in at `/dashboard/volunteer/checkin`.
  - **Doctor (Negative + Positive)**:
    - Unverified (`PENDING`) doctor is routed to `/auth/account-status` and receives `403` from `GET /api/doctor/overview`.
    - Verified doctor creates a new consultation for `E2E Patient A` at `/dashboard/doctor/consultations` and issues a `Paracetamol` `500mg` prescription at `/dashboard/doctor/prescriptions`.
  - **Admin**: Reviews and approves `Dr. E2E Pending` at `/dashboard/admin/doctors`.

### B. Automated Accessibility Audit (`frontend/e2e/a11y.spec.ts`)
- `@axe-core/playwright` (`wcag2a`, `wcag2aa`) executed on:
  - Public routes: `/`, `/auth/login`, `/auth/register`
  - Role dashboards: `/dashboard/admin`, `/dashboard/doctor`, `/dashboard/organizer`, `/dashboard/volunteer`, `/dashboard/patient`

### C. Supporting Static & CI Checks
- `npm --prefix frontend run lint` (Next.js ESLint)
- `npm --prefix frontend run typecheck` (`tsc --noEmit`)
- `.github/workflows/ci.yml`: Added `e2e` job (`needs: [backend, frontend]`) installing Chromium and uploading `frontend/playwright-report/` and `frontend/test-results/` on failure.
- `.github/workflows/ci.yml`: Added `e2e-postgres` job (`needs: [backend, frontend]`) with PostgreSQL 16 and Redis 7 service containers for full-stack E2E coverage (**UNVERIFIED** — job defined but not yet pushed/executed in GitHub Actions).

---

## 2. Observed Results

| Suite / Command | Outcome | Counts & Timing |
| :--- | :--- | :--- |
| `npm --prefix frontend run test:e2e` (`auth-rbac.spec.ts`) | **PASSED** | `7 passed` (`ADMIN`, `ORGANIZER`, `DOCTOR`, `VOLUNTEER`, `PATIENT` login/logout; patient RBAC route block; Patient A/B IDOR check) |
| `npm --prefix frontend run test:e2e` (`workflows.spec.ts`) | **PASSED** | `5 passed` (organizer camp creation, patient registration + QR pass + full camp check, volunteer QR check-in, doctor consultation & prescription + unverified doctor refusal, admin doctor approval) |
| `npm --prefix frontend run test:e2e` (`z-rate-limit.spec.ts`) | **PASSED** | `1 passed` (login `429` rate limit after repeated wrong passwords) |
| `npm --prefix frontend run test:e2e` (`a11y.spec.ts`) | **19 passed** ✅ | All 6 accessibility tests pass after `Toast.tsx` (`role="status"`) and `Footer.tsx` (`text-violet-400`) fixes — previous 3 `axe-core` failures resolved |
| **Combined `npm --prefix frontend run test:e2e`** | **19 passed, 0 failed** | Chromium headless, 1 worker, SQLite E2E DB |
| `npm --prefix frontend run lint` | **PASSED** (`exit 0`) | 0 errors; 1 pre-existing unused import warning (`RefreshCw` in `PatientSchedulingWorkspace.tsx:15`) |
| `npm --prefix frontend run typecheck` | **PASSED** (`exit 0`) | 0 TypeScript errors |
| `e2e-postgres` CI job (GitHub Actions) | **UNVERIFIED** | Defined in `.github/workflows/ci.yml`; requires push to execute |

> **Note on format:check**: `npm --prefix frontend run format:check` reports 257 pre-existing files with Prettier style differences — these are from the original branch and are **not regressions introduced on `test/e2e`**. The 3 files touched in this stage (`Toast.tsx`, `Footer.tsx`, `z-rate-limit.spec.ts`) all passed Prettier formatting after being processed with `npx prettier --write`.

---

## 3. Accessibility Fixes Applied

### Fix 1: `aria-prohibited-attr` — Toast Notification Container (`Toast.tsx`)

**Root cause:** `aria-label` is prohibited on a `<div>` that has no valid ARIA `role`. Axe rules require a named landmark role (e.g. `role="region"`) or a live-region role (e.g. `role="status"`) to allow `aria-label`.

**Fix applied** in [`frontend/src/components/feedback/Toast.tsx`](../frontend/src/components/feedback/Toast.tsx) (commit on `test/e2e`):

```diff
- <div
+ <div
+   role="status"
    aria-live="polite"
    aria-label="Notifications"
    className="pointer-events-none fixed bottom-4 right-4 z-50 ..."
  >
```

`role="status"` is the semantically correct ARIA role for a polite live region that surfaces application status updates (toast notifications). It is compatible with `aria-live="polite"` and allows `aria-label`. No design or behavior change.

### Fix 2: `color-contrast` — Footer Small Heading (`Footer.tsx`)

**Root cause:** `text-accent-violet` = `#8B5CF6` at `12px / font-semibold` on `#0C1322` measures `4.38:1` — below the WCAG 2.1 AA minimum of `4.5:1` for small text (< 18pt regular or < 14pt bold).

**Fix applied** in [`frontend/src/components/layout/Footer.tsx`](../frontend/src/components/layout/Footer.tsx) (commit on `test/e2e`):

```diff
- <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-accent-violet">
+ <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-violet-400">
```

`text-violet-400` = `#A78BFA`, contrast ratio ~**5.4:1** on `#0C1322` — passes WCAG AA at all sizes. No design intent change (still violet, slightly lighter for accessibility).

### Audit of All `text-accent-violet` Occurrences

A full scan of `frontend/src/**/*.tsx` and `frontend/src/**/*.ts` found 5 occurrences:

| File | Line | Context | Text? | Action |
| :--- | :--- | :--- | :--- | :--- |
| `Footer.tsx` | 82 | `h3` heading `text-xs font-semibold` | ✅ Yes | **Fixed** → `text-violet-400` |
| `AboutMissionSection.tsx` | 203 | Icon class `h-5 w-5 text-accent-violet` on `aria-hidden` SVG | ❌ Icon only | No action needed |
| `HealthcareServicesSection.tsx` | 27 | Icon badge combined class string | ❌ Icon only | No action needed |
| `HowItWorksSection.tsx` | 72 | Step circle border+icon color on `aria-hidden` SVG | ❌ Icon only | No action needed |
| `ImpactStatsSection.tsx` | 38 | Icon badge `accentClass` for `aria-hidden` icon | ❌ Icon only | No action needed |

WCAG contrast requirements apply to text, not to decorative or `aria-hidden` graphics. The `Footer.tsx` heading is the only real violation.

---

## 4. Test Order Dependencies

The E2E test suite has the following known ordering constraints:

### A. `workflows.spec.ts` — Sequential data dependencies

The 5 workflow tests share state through the seeded SQLite (or PostgreSQL) database:

1. **Organizer camp creation** — no dependencies.
2. **Patient registration + QR pass + full-camp rejection** — depends on seeded camps being present. The `[E2E] Wellness Screening Camp` must exist (seeded) and `[E2E] Full Capacity Camp` must have `max_capacity=0`.
3. **Volunteer check-in** — depends on Patient A having registered in test 2 (the registration creates the digital pass).
4. **Doctor consultation + prescription + unverified doctor block** — `Authorized Patient` (Patient A) must exist and be active; `Dr. E2E Pending` must have `PENDING` verification status (seeded).
5. **Admin doctor approval** — `Dr. E2E Pending` must still have `PENDING` status (not yet approved by a prior test).

These dependencies are satisfied by running the spec file in order (Playwright 1-worker serial mode). **Do not randomize test order within `workflows.spec.ts`.**

### B. `z-rate-limit.spec.ts` — Shared per-IP rate limit window

The backend rate limiter keys on **both the account email AND the client IP** (`127.0.0.1` in local E2E). All tests in a Playwright run share the same IP. The rate-limit test requires 5+ failed login attempts to trigger a `429` on the target account; if other tests have already consumed part of the per-IP sliding window, they may interfere.

**Mitigation applied:** The file is named `z-rate-limit.spec.ts` (runs last alphabetically). The test also calls `page.context().clearCookies()` before its login loop.

**If the backend is ever updated to support per-account-only rate limiting** (keying only on email, not IP), this ordering constraint becomes unnecessary and the test becomes fully isolated.

---

## 5. Explicitly UNVERIFIED Items

- **GitHub Actions `e2e` job on Ubuntu (`ubuntu-latest`)**: `.github/workflows/ci.yml` has both `e2e` (SQLite) and `e2e-postgres` (PostgreSQL 16 + Redis 7) jobs, but `test/e2e` has not been pushed to GitHub yet. Remote CI execution and artifact upload on failure remain **UNVERIFIED**.
- **Playwright E2E against PostgreSQL 16 + Redis 7 (`e2e-postgres` CI job)**: The `e2e-postgres` job is defined with service containers and passes `SCHCMS_DATABASE_URL` + `SCHCMS_REDIS_URL` to `start_e2e_backend.py`, which switches from SQLite to PostgreSQL when the env var is set. This job has **not run** — it is UNVERIFIED until pushed and executed in GitHub Actions.
- **Real external integrations**: Live MSG91 SMS delivery / DLT templates, S3/R2 object storage uploads, and external AI LLM calls were not exercised in E2E tests (**UNVERIFIED**).
- **Firefox / WebKit / Mobile Safari**: Playwright config targets Desktop Chromium only (**UNVERIFIED** on other engines).

---

## 6. SMS Migration 0019 & Related Code

### What `0019_sms_delivery_phone_verification.py` adds

Migration revision `0019_sms_delivery` (parent: `0018_pg_constraints_audit_len`) adds:

**On `users` table:**
- `phone_lookup_hash VARCHAR(64)` — HMAC-SHA256 keyed fingerprint of the normalized phone number; used for lookup without storing a reversible phone value. Indexed.
- `phone_verified_at TIMESTAMPTZ` — timestamp when phone verification was confirmed.

**On `notification_preferences` table:**
- `sms_enabled BOOLEAN NOT NULL DEFAULT false` — patient-level SMS opt-in.
- `sms_reminders_enabled BOOLEAN NOT NULL DEFAULT false` — patient-level reminder opt-in.

**On `scheduled_reminder_jobs` table:**
- `camp_registration_id UUID` → FK → `camp_registrations.id` (CASCADE). Indexed.

**On `notification_deliveries` table:**
- `scheduled_job_id UUID` → FK → `scheduled_reminder_jobs.id` (CASCADE), with UNIQUE constraint (one delivery row per job).
- `template_key VARCHAR(80)` — identifies the SMS template (e.g. `camp_registration`, `appointment_reminder`).
- `provider_name VARCHAR(40)` — provider used for delivery (e.g. `msg91`, `console`).
- `provider_response_code VARCHAR(40)` — raw HTTP status or provider code.
- `masked_recipient VARCHAR(32)` — masked phone number for audit display (e.g. `+91****1234`).
- `next_attempt_at TIMESTAMPTZ` — scheduled retry time (indexed).
- `dead_lettered_at TIMESTAMPTZ` — when the delivery was permanently failed.

**New tables:**
- `phone_verification_challenges` — OTP challenges: `id`, `user_id` (FK CASCADE), `phone_lookup_hash`, `token_hash` (UNIQUE SHA-256 of `challenge_id:code`), `expires_at`, `attempt_count`, `consumed_at`, `created_at`. Indexed on `user_id`.
- `sms_rate_limit_buckets` — per-provider token-bucket rows: `bucket_key` (PK), `token_balance FLOAT`, `updated_at`. Used by the SMS worker's database-level rate-limiter.

### Source Files

| File | Role |
| :--- | :--- |
| `backend/alembic/versions/0019_sms_delivery_phone_verification.py` | Schema migration |
| `backend/app/services/sms_provider.py` | Provider interface + `ConsoleSmsProvider` (dev/test, no-op) + `Msg91SmsProvider` (MSG91 Flow API) + `WhatsAppProviderSlot` (unimplemented) |
| `backend/app/services/sms_service.py` | Queue creation (`enqueue_sms_job`), camp/appointment reminder scheduling (`enqueue_camp_registration_messages`, `enqueue_camp_reminders`, `enqueue_appointment_reminders`, `schedule_due_sms_reminders`), cancellation (`cancel_pending_sms_jobs`), and schedule-change re-queueing (`enqueue_camp_schedule_change`, `enqueue_appointment_schedule_change`) |
| `backend/app/services/sms_rate_limit.py` | Database token-bucket rate limiter (`consume_sms_rate_tokens`), enforcing per-user/per-provider SMS send rates using `sms_rate_limit_buckets` rows with PostgreSQL row locks |
| `backend/app/services/sms_templates.py` | Template registry, phone normalization (`normalize_phone_number`), masking (`mask_phone_number`), and `build_sms_template_message` |
| `backend/app/workers/sms_worker.py` | Standalone async worker: claims one due `notification_deliveries` row (`SKIP LOCKED`), enforces consent/opt-in/phone-verification checks, calls provider, records result, schedules retry with exponential backoff, dead-letters on max attempts |
| `backend/app/api/routes/admin_operations.py` | Only active API call site: imports `enqueue_camp_schedule_change` from `sms_service` and calls it when an admin updates/cancels a camp (re-queues change notifications for all registered patients) |

### When SMS is Active in Production

SMS is **opt-in and provider-gated**:

| Environment variable | Effect |
| :--- | :--- |
| `SCHCMS_SMS_PROVIDER=console` (default in dev/test) | Console logs only; no real SMS sent |
| `SCHCMS_SMS_PROVIDER=msg91` + `SCHCMS_SMS_MSG91_AUTH_KEY=<key>` + DLT template IDs configured | Real MSG91 Flow API calls; production path |
| `SCHCMS_SMS_WORKER_ENABLED=true` | Standalone worker (`python -m app.workers.sms_worker`) begins polling the database queue |

**In E2E tests** (`start_e2e_backend.py`), no `SCHCMS_SMS_PROVIDER` or `SCHCMS_SMS_WORKER_ENABLED` is set, so the default `console` provider is active and the worker is not started. SMS queue rows may be inserted into the SQLite E2E database (e.g. on camp registration), but no actual SMS is dispatched and no worker is running to process them.

**SMS is not exercised in any E2E test.** The queue-insertion code paths are live (e.g. `admin_operations.py` calls `enqueue_camp_schedule_change`), but delivery is a no-op in test/dev mode.

---

## 7. Manual Test Checklist (Per Role)

### Admin (`/dashboard/admin`)
- [ ] Sign in as Admin and verify landing on `/dashboard/admin` with Command Center metrics loaded.
- [ ] Open `/dashboard/admin/doctors`, click **Review** on a `PENDING` doctor, and click **Approve & Verify**; confirm status updates to `APPROVED`.
- [ ] Visit `/dashboard/admin/activity-logs` and confirm approval & auth audit events are recorded.
- [ ] Click **Sign Out** and verify redirect to `/auth/login`.

### Organizer (`/dashboard/organizer`)
- [ ] Sign in as Organizer and verify landing on `/dashboard/organizer`.
- [ ] Navigate to `/dashboard/organizer/camps/new`, submit a new camp, and verify it appears on `/dashboard/organizer/camps`.
- [ ] Assign a verified doctor and volunteer to a camp and inspect `/dashboard/organizer/registrations`.
- [ ] Sign out and confirm protected organizer routes redirect back to `/auth/login`.

### Doctor (`/dashboard/doctor`)
- [ ] Sign in with an unverified (`PENDING`) doctor account and verify redirect to `/auth/account-status` and `403` on clinical APIs.
- [ ] Sign in with an `APPROVED` doctor account and verify landing on `/dashboard/doctor`.
- [ ] Open `/dashboard/doctor/consultations`, start a consultation for an authorized patient, and confirm it appears in the encounter list.
- [ ] Open `/dashboard/doctor/prescriptions`, select the patient, fill medication details, click **Review & Issue** -> **Confirm & Issue Prescription**, and verify issuance.

### Volunteer (`/dashboard/volunteer`)
- [ ] Sign in as Volunteer and verify landing on `/dashboard/volunteer`.
- [ ] Open `/dashboard/volunteer/checkin`, paste/scan a patient's `qr_payload` token, click **Verify & Check In**, and confirm check-in succeeds.
- [ ] Open `/dashboard/volunteer/tasks` and verify task status updates persist on reload.

### Patient (`/dashboard/patient`)
- [ ] Sign in as Patient and verify landing on `/dashboard/patient`.
- [ ] Open `/dashboard/patient/camps`, register for an open camp, and verify a full-capacity camp displays `Full` and rejects registration.
- [ ] Open `/dashboard/patient/passes` and confirm the `PASS-*` Digital QR Pass renders with QR code.
- [ ] Attempt to visit `/dashboard/admin` or `/dashboard/doctor` directly and verify access is blocked.
