# PulseCamp Health — Stage TEST-1 E2E & Accessibility Test Report

**Branch:** `test/e2e`  
**Execution Date:** 2026-11-30  
**Scope:** End-to-end browser workflows, RBAC & negative security controls, and `axe-core` WCAG 2.1 A/AA accessibility audits against a live local backend (`start_e2e_backend.py` + Alembic `0001`–`0018_sms_delivery` + seeded fictional data) and Next.js frontend (`http://localhost:3000`).  
**Constraint Compliance:** Zero application feature or UI code was modified. No tests were weakened or skipped to force passes.

---

## 1. What Was Tested

### A. Playwright E2E Functional Suite (`frontend/e2e/`)
- **5-Role Authentication & Landing (`auth-rbac.spec.ts`)**: UI login and logout for `ADMIN`, `ORGANIZER`, `DOCTOR`, `VOLUNTEER`, and `PATIENT`, verifying landing on `/dashboard/{role}` and clean sign-out redirect to `/auth/login`.
- **Negative RBAC & API Authorization (`auth-rbac.spec.ts`)**:
  - Patient visiting `/dashboard/admin` and `/dashboard/doctor` is blocked/redirected away from privileged routes.
  - Patient A attempting IDOR read (`GET /api/patient/medical-records/{recordIdB}`) on Patient B's encrypted medical record receives `403` or `404`.
- **Rate Limiting (`z-rate-limit.spec.ts`)**: Repeated wrong-password login attempts trigger HTTP `429` and display the rate-limit/lockout error banner. (Placed in `z-rate-limit.spec.ts` to run last so the shared `127.0.0.1` IP rate-limit window does not block subsequent browser tests.)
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

---

## 2. Observed Results

| Suite / Command | Outcome | Counts & Timing |
| :--- | :--- | :--- |
| `npm --prefix frontend run test:e2e` (`auth-rbac.spec.ts`) | **PASSED** | `7 passed` (`ADMIN`, `ORGANIZER`, `DOCTOR`, `VOLUNTEER`, `PATIENT` login/logout; patient RBAC route block; Patient A/B IDOR check) |
| `npm --prefix frontend run test:e2e` (`workflows.spec.ts`) | **PASSED** | `5 passed` (organizer camp creation, patient registration + QR pass + full camp check, volunteer QR check-in, doctor consultation & prescription + unverified doctor refusal, admin doctor approval) |
| `npm --prefix frontend run test:e2e` (`z-rate-limit.spec.ts`) | **PASSED** | `1 passed` (login `429` rate limit after repeated wrong passwords) |
| `npm --prefix frontend run test:e2e` (`a11y.spec.ts`) | **FAILED** (Real Violations) | `3 passed, 3 failed` (`ORGANIZER`, `VOLUNTEER`, `PATIENT` passed in final run; `/`, `/dashboard/admin`, `/dashboard/doctor` failed strict `axe-core` checks) |
| **Combined `npm --prefix frontend run test:e2e`** | **16 passed, 3 failed** | `4.3m` total (Chromium headless, 1 worker, SQLite E2E DB) |
| `npm --prefix frontend run lint` | **PASSED** (`exit 0`) | 0 errors; 1 pre-existing unused import warning (`RefreshCw` in `PatientSchedulingWorkspace.tsx:15`) |
| `npm --prefix frontend run typecheck` | **PASSED** (`exit 0`) | 0 TypeScript errors |

---

## 3. Known Failures & Suggested Fixes (Not Modified on `test/e2e`)

1. **`aria-prohibited-attr` (`serious`, WCAG 2.1 SC 4.1.2) — Toast Notification Container**
   - **Observed on:** `/`, `/dashboard/admin`, `/dashboard/doctor` (and intermittently across routes depending on hydration timing).
   - **Failing file:** [`frontend/src/components/feedback/Toast.tsx`](../frontend/src/components/feedback/Toast.tsx) (lines 62–66):
     ```tsx
     <div
       aria-live="polite"
       aria-label="Notifications"
       className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
     >
     ```
   - **Cause:** `aria-label` is prohibited on a `<div>` that has no valid ARIA `role`.
   - **Suggested fix:** Change the element to `<section aria-live="polite" aria-label="Notifications" ...>` or add `role="region"` to the `<div>` (or remove `aria-label` and keep `aria-live="polite"`).

2. **`color-contrast` (`serious`, WCAG 2.1 AA SC 1.4.3) — Footer Heading**
   - **Observed on:** `/` (landing page).
   - **Failing file:** [`frontend/src/components/layout/Footer.tsx`](../frontend/src/components/layout/Footer.tsx) (line 82):
     ```tsx
     <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-accent-violet">
       Contact &amp; Governance
     </h3>
     ```
   - **Cause:** `#8b5cf6` (`text-accent-violet`) at `12px` normal weight against `#0c1322` measures `4.38:1`, below the WCAG AA `4.5:1` minimum contrast ratio.
   - **Suggested fix:** Lighten the violet heading text token for small text (e.g. `#A78BFA` / Tailwind `text-violet-400`, or `font-semibold` at `#A78BFA`) so contrast exceeds `4.5:1` on `#0c1322`.

---

## 4. Explicitly UNVERIFIED Items

- **GitHub Actions `e2e` job on Ubuntu (`ubuntu-latest`)**: `.github/workflows/ci.yml` was updated, but `test/e2e` has not been pushed to GitHub yet, so remote CI execution and artifact upload on failure remain **UNVERIFIED**.
- **Playwright E2E against PostgreSQL 16 + Redis 7**: Local E2E runs used an ephemeral SQLite database (`start_e2e_backend.py`) and in-memory rate limiting/locks. Running the E2E suite against PostgreSQL 16 + Redis 7 remains **UNVERIFIED**.
- **Real external integrations**: Live MSG91 SMS delivery / DLT templates, S3/R2 object storage uploads, and external AI LLM calls were not exercised in E2E tests (**UNVERIFIED**).
- **Firefox / WebKit / Mobile Safari**: Playwright config targets Desktop Chromium only (**UNVERIFIED** on other engines).

---

## 5. Manual Test Checklist (Per Role)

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
