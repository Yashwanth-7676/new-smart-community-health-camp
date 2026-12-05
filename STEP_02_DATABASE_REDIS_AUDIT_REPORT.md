# STEP 02 — Database & Redis Verification Audit Report

**Audit Date:** `2026-12-01`  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp`  
**Branch:** `integration/production-ready`  
**Commit Audited:** `e4e73fa6ebbeb2ebbed4db35322bb7c0d3ffab34`  
**Scope:** Diagnostics and verification only. Zero application, migration, or configuration files were modified.

---

## Executive Summary

| Verification Area | Status | Summary |
| :--- | :--- | :--- |
| **CI — Backend (`postgres:16-alpine` + `redis:7-alpine`)** | **FAIL** | Ruff & `alembic upgrade head` on clean PG16 **PASSED**; `pytest backend/tests -v` **FAILED** (run `46693031756`, job `142805339944`). Exact failing test traceback is **NOT VERIFIED** because GitHub Actions log download returned `403 Forbidden` without auth and `gh` CLI is not installed. |
| **CI — Frontend (Node 22)** | **PASS** | Prettier, ESLint, TypeScript, Vitest, and Next.js production build all **PASSED** (job `142805340677`). |
| **CI — E2E (SQLite)** | **BLOCKED** | **SKIPPED** in CI (`142806933328`) because `needs: [backend, frontend]` blocked on Backend failure. (Passed `19/19` locally on SQLite in Step 01.) |
| **CI — E2E (`PostgreSQL 16 + Redis 7`)** | **BLOCKED** | **SKIPPED** in CI (`142806934163`) because `needs: [backend, frontend]` blocked on Backend failure. |
| **Local PostgreSQL 16 Verification** | **BLOCKED** | `Docker Desktop.exe` is installed, but `com.docker.service` is `Stopped` (`Manual`) and `docker desktop start` could not bring up `dockerDesktopLinuxEngine`. No native `psql`/`pg_isready` is installed. |
| **Local Redis 7 Verification** | **BLOCKED** | Blocked by stopped Docker daemon; no native `redis-server`/`redis-cli` installed; `docker-compose.yml` also lacks a `redis` service. |
| **SQLite / In-Memory Baseline (Carried from Step 01)** | **PASS** | `alembic heads` = `0019_sms_delivery`, `pytest` = `62 passed, 2 skipped`, `vitest --maxWorkers=1` = `44 passed`, `playwright` = `19 passed`. |

---

## Phase 1 — GitHub Actions Inspection (Run `46693031756`)

**Workflow:** `CI` (`https://github.com/Yashwanth-7676/new-smart-community-health-camp/actions/runs/46693031756`)  
**Trigger:** Push of `integration/production-ready` (`e4e73fa6ebbeb2ebbed4db35322bb7c0d3ffab34`)  
**Overall Run Status:** `completed` / **FAIL** (`failure`)

### Per-Job Breakdown

1. **`Backend (Ruff, Alembic & Pytest on PostgreSQL 16)` (Job ID `142805339944`) — FAIL**
   - Step 1–6 (Setup, `postgres:16-alpine` + `redis:7-alpine` containers, Python `3.12`, `pip install -e "backend[dev]"`, ephemeral secrets): **PASS**
   - Step 7 (`Run Ruff lint`): **PASS**
   - Step 8 (`Verify Alembic upgrade head on clean PostgreSQL 16`): **PASS** (`0001` through `0019_sms_delivery` applied cleanly on fresh PostgreSQL 16!)
   - Step 9 (`Run Pytest suite against PostgreSQL 16 (including SMS worker concurrency)`): **FAIL**
   - *Log Access Constraint*: Fetching `https://api.github.com/repos/Yashwanth-7676/new-smart-community-health-camp/actions/jobs/142805339944/logs` returned `403 Forbidden` (GitHub requires authentication to download raw Actions logs), and `gh` CLI is not installed on this machine. Therefore, the exact failing Pytest case(s), error lines, and skipped count in CI are **NOT VERIFIED** from remote logs.
   - *Historical Context*: Prior CI runs on `deployment/production` (`46269589380` @ `79ae4f1`) and `feature/sms-notifications` (`46686797051` @ `a05a9fb`) also had `Backend` fail at Pytest on PG16 + Redis 7.

2. **`Frontend (Prettier, ESLint, TypeScript, Vitest & Build)` (Job ID `142805340677`) — PASS**
   - Steps 1–9 (Node `22`, `npm ci`, Prettier, ESLint, `tsc --noEmit`, Vitest, `next build`): **PASS** (`success`).

3. **`E2E (Playwright & Axe Accessibility)` (Job ID `142806933328`) — BLOCKED (`skipped`)**
   - Skipped automatically because `needs: [backend, frontend]` requires `backend` to succeed.

4. **`E2E – PostgreSQL 16 + Redis 7` (Job ID `142806934163`) — BLOCKED (`skipped`)**
   - Skipped automatically because `needs: [backend, frontend]` requires `backend` to succeed.

---

## Phase 2 — Local Environment Inspection

| Check | Result | Details |
| :--- | :--- | :--- |
| **Docker CLI** | Installed | Docker `29.9.3` (API `1.56`, context `desktop-linux`) |
| **Docker Desktop Executable** | Installed | `C:\Program Files\Docker\Docker\Docker Desktop.exe` exists (`True`) |
| **Docker Daemon / Service** | **STOPPED / BLOCKED** | `com.docker.service` is `Stopped` (`StartType: Manual`). `docker desktop start` returned `Status: starting` then failed to expose `//./pipe/dockerDesktopLinuxEngine`; `docker info` fails with pipe not found. |
| **Native PostgreSQL / Redis** | Not installed | `psql`, `pg_isready`, `redis-server`, `redis-cli` not found in `PATH`. |
| **Ports (`5432`, `6379`, `9000`, `1025`, `8025`)** | Free | `Get-NetTCPConnection` returned zero listeners — no port conflicts. |
| **`docker-compose.yml` Services** | **PARTIAL** | Defines `postgres` (`postgres:16-alpine` on `5432`), `minio` (`9000`/`9001`), and `mailpit` (`1025`/`8025`). **Missing `redis` (`redis:7-alpine`) service** — local Compose cannot start Redis 7 without adding it or running a separate container. |
| **Env Requirements (`backend/.env.example`)** | Verified | Requires `SCHCMS_DATABASE_URL`, `SCHCMS_JWT_SECRET_KEY`, `SCHCMS_FIELD_ENCRYPTION_KEY`, and `SCHCMS_REDIS_URL` (for Redis rate limiter/locks/SSE) / `SCHCMS_TEST_DATABASE_URL` + `SCHCMS_TEST_REDIS_URL` (for pytest). No secrets printed or altered. |

---

## Phase 3 — PostgreSQL 16 Migration & Test Results

- **CI `alembic upgrade head` on clean PostgreSQL 16**: **PASS** (Job `142805339944`, Step 8 succeeded).
- **CI Pytest on PostgreSQL 16**: **FAIL** (Job `142805339944`, Step 9 failed; exact failing test(s) **NOT VERIFIED** without log access or local PG16).
- **Local PostgreSQL 16 Migration, Rollback & Model Verification**: **BLOCKED** (Docker daemon stopped; cannot spin up `postgres:16-alpine`).
- **Carried SQLite Baseline (Step 01)**: **PASS** (`alembic heads` = `0019_sms_delivery`; `pytest` = `62 passed, 2 skipped`, skipping the 2 PG-only tests).

---

## Phase 4 — Redis 7 & SMS Worker Verification

- **Live Redis 7 (`test_live_redis_rate_limiter_locks_and_pubsub`)**: **NOT VERIFIED / BLOCKED** locally (Docker daemon stopped; no local Redis on `6379`). CI outcome inside Job `142805339944` Step 9 is **NOT VERIFIED** due to `403` on log download.
- **SMS Worker PostgreSQL Concurrency (`test_postgres_workers_do_not_send_the_same_delivery_twice`)**: **BLOCKED** locally (requires PostgreSQL 16); CI outcome inside Step 9 is **NOT VERIFIED** separately from the overall Step 9 failure.
- **In-Memory / SQLite SMS & Rate-Limit Coverage (Carried from Step 01)**: **PASS** (`test_sms_provider.py`, `test_sms_worker.py` non-PG cases, `test_hardening_ops2b.py::test_in_memory_rate_limiter_locks_and_broker`).

---

## Phase 5 — Candidate Files, Production Risks & Unblocking Next Steps

### Files Potentially Requiring Attention (Pending Log / Local PG16 Confirmation)
- [`docker-compose.yml`](docker-compose.yml) — Add `redis:7-alpine` service so local developers can run PostgreSQL 16 + Redis 7 together.
- [`backend/tests/test_migrations_and_postgres.py`](backend/tests/test_migrations_and_postgres.py) — Primary suspect for PG16 `test_alembic_upgrade_head_empty_db_no_drift` or concurrency assertions once CI logs / local PG16 run.
- [`backend/tests/test_sms_worker.py`](backend/tests/test_sms_worker.py) & [`backend/tests/test_hardening_ops2b.py`](backend/tests/test_hardening_ops2b.py) — Primary tests exercising PG16 `SKIP LOCKED` and `SCHCMS_TEST_REDIS_URL`.
- [`backend/alembic/versions/0018_pg_constraints_audit_len.py`](backend/alembic/versions/0018_pg_constraints_audit_len.py) & [`backend/alembic/versions/0019_sms_delivery_phone_verification.py`](backend/alembic/versions/0019_sms_delivery_phone_verification.py) — Migration parity with ORM models on PostgreSQL 16.
- [`backend/tests/conftest.py`](backend/tests/conftest.py) — `SCHCMS_TEST_DATABASE_URL` schema reset & `TRUNCATE ... RESTART IDENTITY CASCADE` fixtures.

### Production Risks & Unresolved Issues
1. **Unresolved Backend PG16 / Redis 7 CI Failure**: `Backend` Step 9 failed in Run `46693031756` (`e4e73fa`), which also prevented both Playwright E2E CI jobs from running.
2. **Local Docker Unavailable to Agent**: `com.docker.service` is stopped and requires interactive/elevated startup by the user before local PG16 + Redis 7 containers can be tested.
3. **Compose Parity Gap**: `docker-compose.yml` does not include Redis 7 (`redis:7-alpine`).

### Recommended Next Step (Awaiting Your Approval)
To unblock exact root-cause diagnosis in seconds, please do **one** of the following and approve proceeding:
1. **Start Docker Desktop manually** on Windows (so `docker info` succeeds), then approve running local isolated `postgres:16-alpine` and `redis:7-alpine` containers for `alembic` + `pytest` + `e2e-postgres`, **OR**
2. **Paste the failing Step 9 lines** from GitHub Actions Job `142805339944` (`https://github.com/Yashwanth-7676/new-smart-community-health-camp/actions/runs/46693031756`) so we can diagnose and fix the exact PG16/Redis 7 failure immediately.
