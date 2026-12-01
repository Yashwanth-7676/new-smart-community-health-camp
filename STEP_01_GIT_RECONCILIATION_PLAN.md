# STEP 01 — PulseCamp Health Git Reconciliation & Cleanup Plan

**Prepared On:** `2026-12-01`  
**Audit Scope:** Read-only forensic inspection of `deployment/production`, `feature/sms-notifications`, and `test/e2e`  
**Safety Status:** **PLAN ONLY — Zero merges, cherry-picks, rebases, migration edits, deletions, or pushes have been executed.**

---

## 1. Executive Summary & Forensic Topology

Three active development tracks diverged from common deployment/SMS baselines and must be unified cleanly onto a new branch `integration/production-ready` without losing commits, overwriting `.env` files, touching original branches, or breaking Alembic's PostgreSQL 16 migration chain:

| Track / Branch | Head Commit | Worktree Location | Key Contributions | Critical Conflicts / Hazards |
| :--- | :--- | :--- | :--- | :--- |
| `deployment/production` | `79ae4f1` | — (`origin/deployment/production`) | PG16 QR `B64:` payload fix (`encrypt_field_b64` / `decrypt_field_b64`), `AuthAuditLog.resource_id` `64 -> 128`, `0018_pg_constraints_audit_len`, `rotate_encryption_keys.py` B64 compat, `test_health.py` PG fix, `ci.yml` secret masking + Node 22 | Collides on Alembic `0018_*` prefix with `feature/sms-notifications` |
| `feature/sms-notifications` | `a05a9fb` | Main workspace (`d:/yashwanth project/new community project`) | SMS provider/templates/queue/OTP/worker (`af87d6a`..`3b5a3b5`), `0018_sms_delivery_phone_verification`, redesigned 4-card `Footer.tsx` + `footer.test.tsx` (`6251a24`) | Missing `79ae4f1` PG fixes; collides on `0018_*`; `6251a24` & `a05a9fb` accidentally tracked `new-smart-community-health-camp` (`160000` gitlink) and `test-results/.last-run.json`; lacks `Toast.tsx` & `Footer.tsx` a11y fixes |
| `test/e2e` | `52b0d7b` | Separate worktree (`C:/Users/yashy/AppData/Local/Temp/pulsecamp-e2e-wt`) | Playwright E2E suite (19 tests), axe-core checks, `Toast.tsx` `role="status"`, `Footer.tsx` contrast fix (`text-violet-400`), `e2e` + `e2e-postgres` CI jobs, `docs/TEST_REPORT.md` | Branched from `3b5a3b5` before `6251a24`; `Footer.tsx` conflicts with `6251a24` redesign; missing `79ae4f1` PG fixes |

---

## 2. Task 1 — Git Forensic Inspection Results

### 2.1 Branch, Remote & Worktree State
- **Main workspace (`d:/yashwanth project/new community project`)**: `* feature/sms-notifications` @ `a05a9fb` (`[origin/feature/sms-notifications]`), working tree clean.
- **Secondary worktree (`C:/Users/yashy/AppData/Local/Temp/pulsecamp-e2e-wt`)**: `test/e2e` @ `52b0d7b` (`[origin/test/e2e]`), working tree clean.
- **Remote `origin`**: `https://github.com/Yashwanth-7676/new-smart-community-health-camp.git`
- **All remote refs**: `origin/HEAD -> origin/main` (`8f888b0`), `origin/deployment/production` (`79ae4f1`), `origin/feature/sms-notifications` (`a05a9fb`), `origin/ops/ci-postgres` (`45eba8c`), `origin/test/e2e` (`52b0d7b`).

### 2.2 Merge-Base Relationships
| Branch Pair | Merge-Base Commit | Significance |
| :--- | :--- | :--- |
| `deployment/production` (`79ae4f1`) ↔ `feature/sms-notifications` (`a05a9fb`) | `b06b9f2` (`ops(deploy): add Next.js API proxy, asyncpg SSL, Dockerfile, render.yaml, and CI trigger`) | `feature/sms-notifications` branched before `79ae4f1` PG CI fixes were committed. |
| `feature/sms-notifications` (`a05a9fb`) ↔ `test/e2e` (`52b0d7b`) | `3b5a3b5` (`docs: record PostgreSQL verification results`) | `test/e2e` includes all SMS commits (`af87d6a`..`3b5a3b5`), while `6251a24` & `a05a9fb` landed only on `feature/sms-notifications`. |
| `deployment/production` (`79ae4f1`) ↔ `test/e2e` (`52b0d7b`) | `b06b9f2` | `test/e2e` also lacks `79ae4f1`. |

### 2.3 Origin of Key Commits
1. **`b06b9f2`**: Next.js `/api/:path*` rewrite proxy, `asyncpg` SSL URL normalization, `backend/Dockerfile`, `render.yaml`, CI triggers.
2. **`79ae4f1` (`deployment/production`)**: Fixed GitHub Actions PostgreSQL 16 CI failures — `encrypt_field_b64`/`decrypt_field_b64` in `backend/app/core/security.py` & `checkin_service.py`, `AuthAuditLog.resource_id` `String(64) -> String(128)` in `models/auth.py`, `0018_pg_constraints_audit_len.py`, `rotate_encryption_keys.py` string/bytes handling, `test_health.py` dynamic dialect check, `test_security_performance_audit.py` explicit default JWT check, `test_hardening_ops2b.py` B64/audit test, Node 22 + `::add-mask::` in `.github/workflows/ci.yml`.
3. **`af87d6a` -> `3b5a3b5` (`feature/sms-notifications` core)**: Full SMS subsystem (`sms_provider.py`, `sms_service.py`, `sms_rate_limit.py`, `sms_templates.py`, `sms_verification_service.py`, `sms_worker.py`, `0018_sms_delivery_phone_verification.py`, `test_sms_provider.py`, `test_sms_worker.py`, `docs/NOTIFICATIONS.md`, `NotificationCenterWorkspace.tsx` phone verification UI).
4. **`6251a24` (`Fix backend CI failures` on `feature/sms-notifications`)**: Despite its commit message, it modified **zero backend files**. It redesigned `frontend/src/components/layout/Footer.tsx` (219-line diff -> 4-card glassmorphic footer with Developer & Contact info) + added `frontend/src/__tests__/footer.test.tsx`, and accidentally added `new-smart-community-health-camp` (`160000` gitlink @ `45eba8c`) and `test-results/.last-run.json`.
5. **`a05a9fb` (`Update complete project` on `feature/sms-notifications`)**: Updated only the accidental gitlink pointer `new-smart-community-health-camp` from `45eba8c` to `6251a24`.
6. **`cdcbd9e` & `52b0d7b` (`test/e2e`)**: Added Playwright E2E suite (`frontend/playwright.config.ts`, `frontend/e2e/*`), `e2e` & `e2e-postgres` CI jobs (`.github/workflows/ci.yml`), `Toast.tsx` `role="status"` fix, `Footer.tsx` `text-violet-400` fix (on the pre-`6251a24` footer), and `docs/TEST_REPORT.md`.

### 2.4 Dry-Run `git merge-tree --write-tree` Conflict Check
- **`deployment/production` + `feature/sms-notifications`**: **0 Git text conflicts** — *however*, causes a **semantic Alembic dual-head conflict** because both have distinct `0018_*.py` files pointing to `down_revision = "0017_timestamp_defaults"`.
- **`feature/sms-notifications` + `test/e2e`**: **1 Git text conflict** in `frontend/src/components/layout/Footer.tsx` (old footer with a11y fix vs `6251a24` redesigned footer).
- **`deployment/production` + `test/e2e`**: **0 Git text conflicts** (still has the `0018_*` dual-head hazard).

---

## 3. Task 2 — Migration Reconciliation Plan

### 3.1 Conflicting Migrations Compared
| Attribute | `0018_pg_constraints_audit_len.py` (`deployment/production`) | `0018_sms_delivery_phone_verification.py` (`feature/sms-notifications`) |
| :--- | :--- | :--- |
| **`revision`** | `"0018_pg_constraints_audit_len"` (30 chars `<= 32`) | `"0018_sms_delivery"` (17 chars `<= 32`) |
| **Current `down_revision`** | `"0017_timestamp_defaults"` | `"0017_timestamp_defaults"` |
| **Tables / Columns Affected** | `auth_audit_logs.resource_id` (`64 -> 128`), unique index/constraint parity on `camp_digital_passes.token_hash`, `camp_checkin_events.registration_id`, `notification_preferences.user_id`, `analytics_reports.report_reference`, `scheduled_report_runs.run_window_key` | `users` (`phone_lookup_hash`, `phone_verified_at`), `notification_preferences` (`sms_enabled`, `sms_reminders_enabled`), `scheduled_reminder_jobs` (`camp_registration_id`), `notification_deliveries` (`scheduled_job_id`, SMS tracking cols), new `phone_verification_challenges` & `sms_rate_limit_buckets` |

### 3.2 Target Linear Migration Chain
Because `0018_pg_constraints_audit_len` only adjusts `notification_preferences(user_id)`'s unique index/constraint and `0018_sms_delivery` only adds boolean columns `sms_enabled` & `sms_reminders_enabled` (plus columns/tables orthogonal to `0018_pg_constraints_audit_len`), they compose cleanly in order:

```text
0017_timestamp_defaults
  └── 0018_pg_constraints_audit_len   (keep unchanged from deployment/production)
        └── 0019_sms_delivery         (rename file 0018_sms_delivery_phone_verification.py
                                       -> 0019_sms_delivery_phone_verification.py,
                                       update revision = "0019_sms_delivery",
                                       down_revision = "0018_pg_constraints_audit_len")
```

### 3.3 Compatibility Verification Checklist (During Execution)
1. **Revision Length Limit (PostgreSQL `alembic_version.version_num` = `VARCHAR(32)`)**:
   - `"0018_pg_constraints_audit_len"` = 30 chars (valid)
   - `"0019_sms_delivery"` = 17 chars (valid)
2. **Alembic Heads**: Must show strictly **1 head**: `0019_sms_delivery (head)`.
3. **ORM Parity**: `AuthAuditLog.resource_id` (`String(128)`), `NotificationPreference.user_id` (`unique=True, index=True`), `CampDigitalPass.token_hash` (`unique=True, index=True`), `CampCheckinEvent.registration_id` (`unique=True`), `AnalyticsReport.report_reference` (`unique=True, index=True`), `ScheduledReportRun.run_window_key` (`unique=True, index=True`), plus all SMS models match `0018` + `0019`.
4. **Docs & Test References**: Update hardcoded `0018_sms_delivery` / `0018_sms_delivery_phone_verification.py` documentation references in `PROJECT_MASTER_CONTEXT.md`, `RUN_LOCAL.md`, and `docs/TEST_REPORT.md` to `0019_sms_delivery` / `0019_sms_delivery_phone_verification.py`.
5. **SQLite & PostgreSQL Execution**: Run `test_migrations_and_postgres.py::test_alembic_upgrade_head_empty_db_no_drift` (and `downgrade`/`upgrade` smoke test on an ephemeral local DB, **never** modifying production DB data). Note: any existing local dev DB stamped at `0018_sms_delivery` should be reset/re-seeded via `seed_dev.py` or stamped cleanly rather than altered in prod.

---

## 4. Task 3 — Code Reconciliation Plan

| Component | Source Branch | Integration Action |
| :--- | :--- | :--- |
| `encrypt_field_b64` / `decrypt_field_b64`, `get_ciphertext_key_id` (`bytes \| str`) | `deployment/production` (`79ae4f1`) | Preserved natively by branching `integration/production-ready` from `deployment/production`; untouched by SMS/E2E merges. |
| `checkin_service.py` PG QR base64 payload & `models/auth.py` `resource_id: String(128)` | `deployment/production` (`79ae4f1`) | Preserved from base; verify SMS/E2E merges do not overwrite (`0` diffs in those files on `feature/sms-notifications` and `test/e2e`). |
| `rotate_encryption_keys.py`, `test_health.py`, `test_hardening_ops2b.py`, `test_security_performance_audit.py` | `deployment/production` (`79ae4f1`) | Preserved from base. |
| Full SMS subsystem (`sms_provider.py`, `sms_service.py`, `sms_rate_limit.py`, `sms_templates.py`, `sms_verification_service.py`, `sms_worker.py`, tests, frontend UI/services/types, `docs/NOTIFICATIONS.md`) | `feature/sms-notifications` (`a05a9fb`) | Brought in cleanly via `--no-commit --no-ff` merge of `feature/sms-notifications`, with migration renumbered to `0019_sms_delivery`. |
| Redesigned 4-card `Footer.tsx` + `footer.test.tsx` | `feature/sms-notifications` (`6251a24`) | **Keep** `6251a24`'s redesigned `Footer.tsx` & `footer.test.tsx` when resolving the `Footer.tsx` conflict with `test/e2e`, and **apply** `test/e2e`'s accessibility fix (`text-accent-violet` -> `text-violet-400` on line 111 `<h2 ...>Developer & Contact</h2>`) so both the new footer design and WCAG AA contrast pass! |
| `Toast.tsx` `role="status"` a11y fix | `test/e2e` (`52b0d7b`) | Merged cleanly from `test/e2e` (neither `79ae4f1` nor `a05a9fb` touched `Toast.tsx`). |
| Playwright E2E suite (`frontend/playwright.config.ts`, `frontend/e2e/*`, `package.json`, `package-lock.json`, `docs/TEST_REPORT.md`) | `test/e2e` (`cdcbd9e`, `52b0d7b`) | Merged cleanly from `test/e2e` (`start_e2e_backend.py` calls `alembic upgrade head`, so it picks up `0018_pg_constraints_audit_len` + `0019_sms_delivery` automatically). |
| `.github/workflows/ci.yml` | Combined (`79ae4f1` + `a05a9fb` + `52b0d7b`) | Verify Node `22`, secret masking `::add-mask::`, `feature/**` + `integration/**` triggers, plus `backend`, `frontend`, `e2e`, and `e2e-postgres` jobs. |

---

## 5. Task 4 — Repository Cleanup Plan

### 5.1 Forensic Verdict on `new-smart-community-health-camp/` (Accidental `160000` Gitlink)
Direct inspection using `--git-dir="new-smart-community-health-camp\.git"` verified:
1. It is a **nested clone of the exact same GitHub repository** (`origin = https://github.com/Yashwanth-7676/new-smart-community-health-camp.git`), with **no `.gitmodules` entry** (causing `git submodule status` to fail with `fatal: no submodule mapping found in .gitmodules`).
2. Local branches inside it: only `feature/sms-notifications` (`6251a24`), `main` (`8f888b0`), and `ops/ci-postgres` (`45eba8c`) — all already present on `origin` and in the outer repo.
3. `git --git-dir=... diff --ignore-all-space --stat` is **empty** (existing `M` status on `backend/*`/`.env.example`/`.gitignore` inside it is strictly CRLF line-ending differences), and `ls-files --others --exclude-standard` is **empty**.
4. Zero `.env`, `.env.local`, or `*.db` files exist inside `new-smart-community-health-camp/`.
- **Safe Cleanup Action**: On `integration/production-ready`, run `git rm --cached new-smart-community-health-camp` (removes the broken gitlink from the Git index without touching the directory on disk unless you explicitly remove the redundant nested clone folder after merging). Also keep `new-smart-community-health-camp/` ignored or delete the nested folder separately after verification so `git status` stays clean.

### 5.2 Other Cleanup Targets
| Item | Status / Finding | Planned Action on `integration/production-ready` |
| :--- | :--- | :--- |
| `test-results/.last-run.json` | Accidentally committed in `6251a24` (Playwright run state JSON) | Remove from Git index (`git rm --cached test-results/.last-run.json`) and add `test-results/` to `.gitignore` alongside `frontend/test-results/` & `frontend/playwright-report/`. |
| Untracked local `.db` files | `schcms_local.db`, `backend/schcms_local.db`, `backend/schcms_live_probe.db`, `backend/schcms_step7_probe.db` — already gitignored via `*.db` | Leave untouched on disk (do not commit; do not delete user's local dev DBs without approval). |
| `.env`, `backend/.env`, `frontend/.env.local` | All untracked & gitignored | **Never touch or overwrite.** |
| Unused ESLint import | `RefreshCw` in `frontend/src/components/scheduling/PatientSchedulingWorkspace.tsx:15` | Remove unused import in dedicated hygiene commit. |
| Empty/stub package folders & directories | `backend/app/modules/__init__.py` (83B), `backend/app/utils/__init__.py` (38B), `frontend/src/modules/index.ts` (305B), `backend/private_storage/clinical_documents` (gitignored runtime dir). Note `frontend/src/app/camps/[id]` and `frontend/src/app/dashboard/patient/camps/[campId]` contain live `page.tsx` routes. | Check references before removing any stub files; leave `private_storage/` and dynamic `[id]`/`[campId]` routes completely untouched. |

---

## 6. Task 5 — Recommended Integration Strategy (`integration/production-ready`)

### 6.1 Base Branch & Merge Order
1. **Base Branch**: Create `integration/production-ready` directly from **`deployment/production` (`79ae4f1`)**.  
   *Why*: Preserves `79ae4f1` PG fixes intact, avoids reverting anything, and makes `git merge` of `feature/sms-notifications` and `test/e2e` additive and predictable.
2. **Step 1 — Merge `feature/sms-notifications` (`a05a9fb`) with `--no-commit --no-ff`**:
   - Dry-run verified 0 Git content conflicts.
   - Before committing the merge:
     - Unstage & drop accidental gitlink (`git rm -f --cached new-smart-community-health-camp`) and `test-results/.last-run.json` (`git rm -f --cached test-results/.last-run.json`).
     - Rename `backend/alembic/versions/0018_sms_delivery_phone_verification.py` -> `0019_sms_delivery_phone_verification.py`, updating `revision = "0019_sms_delivery"` and `down_revision = "0018_pg_constraints_audit_len"`.
     - Verify `deployment/production` PG fixes (`security.py`, `checkin_service.py`, `models/auth.py`, `.github/workflows/ci.yml` Node 22 + masking, `rotate_encryption_keys.py`, tests) remained intact (`git diff deployment/production -- ...`).
   - Commit merge as a clean reconciliation checkpoint.
3. **Step 2 — Merge `test/e2e` (`52b0d7b`) with `--no-commit --no-ff`**:
   - Expected conflict: **only `frontend/src/components/layout/Footer.tsx`**.
   - Resolution: keep `feature/sms-notifications`'s 4-card redesigned `Footer.tsx`, change `text-accent-violet` -> `text-violet-400` on line 111 (`Developer & Contact`), keep `footer.test.tsx`.
   - Ensure `Toast.tsx` has `role="status"` and `.gitignore` includes `test-results/`, `frontend/test-results/`, `frontend/playwright-report/`.
   - Ensure `.github/workflows/ci.yml` includes `integration/**` in `on.push.branches`, Node `22`, secret masking, `backend`, `frontend`, `e2e`, and `e2e-postgres`.
   - Update `0018_sms_delivery` -> `0019_sms_delivery` references in `PROJECT_MASTER_CONTEXT.md`, `RUN_LOCAL.md`, and `docs/TEST_REPORT.md`.
   - Commit merge.
4. **Step 3 — Small Hygiene Commit**: Remove unused `RefreshCw` in `PatientSchedulingWorkspace.tsx:15` (and verified-unused stubs if safe).
5. **Step 4 — Verification Gate (Local before any push)**:
   - Backend: `ruff check backend`, `alembic heads` (must be single `0019_sms_delivery`), `pytest backend/tests -v` (SQLite, plus PostgreSQL 16 + Redis 7 if Docker/services are started).
   - Frontend: `npm --prefix frontend run format:check`, `lint`, `typecheck`, `npx --prefix frontend vitest run --maxWorkers=1`, `build`, and `npm --prefix frontend run test:e2e`.

### 6.2 Rollback Strategy
- All original branches (`main`, `deployment/production`, `feature/sms-notifications`, `test/e2e`, `ops/*`) and the `C:/Users/yashy/AppData/Local/Temp/pulsecamp-e2e-wt` worktree remain **100% untouched** and unmerged during the entire process.
- If `integration/production-ready` has any flaw, switch back to `feature/sms-notifications` and delete only the local `integration/production-ready` branch (`git branch -D integration/production-ready`), or `git merge --abort` during any unfinished merge step. Zero original commits are altered or lost.

---

## 7. Exact Git Commands (Execution Order — DO NOT RUN UNTIL APPROVED)

> **Warning:** Use **a fresh worktree or clean checkout** from `d:/yashwanth project/new community project` after confirming `git status` is clean. Run `powershell` commands line by line after approval.

```powershell
# 0. Pre-flight safety verification (read-only)
Set-Location "d:\yashwanth project\new community project"
git status
git branch -avv
git worktree list

# 1. Create integration/production-ready from deployment/production (79ae4f1)
git checkout -b integration/production-ready deployment/production

# 2. Merge feature/sms-notifications without committing yet (0 Git conflicts expected)
git merge --no-ff --no-commit feature/sms-notifications

# 3. Remove accidental gitlink & Playwright run artifact from Git index only
git rm --cached new-smart-community-health-camp
git rm --cached test-results/.last-run.json

# 4. Renumber SMS migration from 0018 -> 0019 on top of 0018_pg_constraints_audit_len
git mv backend/alembic/versions/0018_sms_delivery_phone_verification.py backend/alembic/versions/0019_sms_delivery_phone_verification.py
# [EDIT REQUIRED BEFORE COMMIT]:
#   In backend/alembic/versions/0019_sms_delivery_phone_verification.py:
#     revision: str = "0019_sms_delivery"
#     down_revision: str | Sequence[str] | None = "0018_pg_constraints_audit_len"

# 5. Inspect staged merge diff (verify 79ae4f1 PG fixes & SMS files both preserved)
git status --short
git diff --cached --stat
# [COMMIT MERGE 1]:
git commit -m "merge: integrate feature/sms-notifications into deployment/production with 0019 migration"

# 6. Merge test/e2e (52b0d7b) without committing yet (expected conflict: Footer.tsx)
git merge --no-ff --no-commit test/e2e
# [CONFLICT RESOLUTION REQUIRED BEFORE COMMIT]:
#   - frontend/src/components/layout/Footer.tsx:
#       Keep 6251a24 redesigned 4-card Footer from HEAD/feature/sms-notifications,
#       apply test/e2e contrast fix (`text-accent-violet` -> `text-violet-400` on Developer & Contact h2).
#   - .gitignore: ensure `test-results/`, `frontend/test-results/`, `frontend/playwright-report/` are ignored.
#   - .github/workflows/ci.yml: ensure `integration/**` trigger, Node 22, secret masking, backend, frontend, e2e, e2e-postgres.
#   - docs/TEST_REPORT.md, RUN_LOCAL.md, PROJECT_MASTER_CONTEXT.md: update 0018_sms_delivery -> 0019_sms_delivery references.
git add -A
git commit -m "merge: integrate test/e2e Playwright suite, axe-core a11y fixes, and PG16 E2E CI job"

# 7. Hygiene commit (unused RefreshCw import in PatientSchedulingWorkspace.tsx)
# [EDIT PatientSchedulingWorkspace.tsx]
git add frontend/src/components/scheduling/PatientSchedulingWorkspace.tsx
git commit -m "chore(frontend): remove unused RefreshCw import"

# 8. Verify Alembic single head & suites before requesting push approval
Push-Location backend
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m pytest tests -v
Pop-Location
npm --prefix frontend run format:check
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npx --prefix frontend vitest run --maxWorkers=1
npm --prefix frontend run build
npm --prefix frontend run test:e2e
```
