# STEP 04 — Full Production Readiness Audit Report (Inspection Only)

**Project:** PulseCamp Health — Smart Community Health Camp Management System  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp`  
**Branch:** `integration/production-ready`  
**Latest Verified Commit:** `a62644a8cbc529a84807834f3152ef472c066b96` (`a62644a`)  
**GitHub Actions Run:** `46891727665` (all 4 jobs `success`)  
**Audit Mode:** Inspection Only (no application files, `.env` files, or branches modified)  
**Audit Date:** `2026-12-02`

---

## 1. Executive Summary

PulseCamp Health's core application security, database schema, and CI/CD verification are in strong shape on `integration/production-ready` (`a62644a`). All four GitHub Actions jobs (`Backend`, `Frontend`, SQLite `E2E`, and `E2E – PostgreSQL 16 + Redis 7`) passed on `a62644a`. Cryptographic controls (Argon2id, short-lived JWTs with `token_version` revocation, rotating refresh-token families with replay detection, double-submit CSRF, and versioned AES-256-GCM field encryption) are well-engineered, and PostgreSQL 16 schema parity across migrations `0001`–`0020` is verified.

However, **four high-priority operational/integration gaps** prevent an unconditional production launch:
1. **Transactional email delivery (`email_service.py`)** lacks SMTP authentication (`username`/`password`), ignores `smtp_enabled`, silently swallows `OSError`, and retains every email (including token previews) in an unbounded in-memory `outbox` list.
2. **Reverse-proxy client IP handling (`backend/Dockerfile`, `auth.py`)** does not enable Uvicorn `--proxy-headers`, so `request.client.host` resolves to the load balancer/proxy IP in cloud deployments, causing all users to share one rate-limit bucket.
3. **Cross-origin cookie compatibility (`auth.py`, `next.config.ts`, `api-client.ts`)** sets `SameSite=Lax` on refresh/CSRF cookies; if the frontend is not proxied through Next.js `rewrites()` (`BACKEND_API_ORIGIN`) on the same origin as the backend, cross-site browser requests can fail refresh-cookie delivery.
4. **Standalone worker & ephemeral report storage (`render.yaml`, `backend/Dockerfile`, `config.py`)**: `render.yaml` deploys only the `pulsecamp-api` web service (`plan: free`) with no separate SMS/reminder worker process, and `analytics_reports_dir` writes exports to ephemeral container disk (`private_storage/analytics_reports`).

**Deployment Readiness Verdict:** **`READY WITH CONDITIONS`**

---

## 2. Explicit Deployment Readiness Verdict

**Verdict:** **`READY WITH CONDITIONS`**

The codebase is **not blocked by schema, test, or cryptographic defects**, and can be deployed once the conditions in Sections 3, 4, and 7 are satisfied (specifically: same-origin `BACKEND_API_ORIGIN` routing or aligned cookie policy, `--proxy-headers` on Uvicorn, authenticated SMTP or disabling unauthenticated email reliance until configured, managed PostgreSQL 16 + Redis 7 + S3/R2, and a dedicated worker service if SMS/reminder workers are enabled).

---

## 3. Critical Blockers

- **None** in core schema, authentication/RBAC, or CI verification (all 4 CI jobs passed on `a62644a`).  
- *Conditional blocker if deploying email verification / password recovery to real users:* `EmailService` (`backend/app/services/email_service.py`) has no SMTP authentication credentials (`username`/`password`) and silently drops `OSError` without logging.

---

## 4. High-Priority Issues

1. **Unauthenticated & Silent-Failure SMTP (`backend/app/services/email_service.py`, `backend/app/core/config.py`)**
   - `EmailService.send_email` connects via `smtplib.SMTP(host, port, timeout=2)` without `smtp.login(...)`, does not check `settings.smtp_enabled`, silently catches `OSError`, and appends every sent email (including `token_for_test`) to `self.outbox` in memory.
2. **Missing Proxy Headers on Uvicorn (`backend/Dockerfile`, `backend/app/api/routes/auth.py`)**
   - `CMD` in `backend/Dockerfile` runs `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1` without `--proxy-headers`. Behind Render/Cloudflare/ALB, `request.client.host` is the proxy IP, collapsing per-IP rate limits (`login:ip:...`, `register:...`, `forgot:...`) across all users.
3. **Cross-Origin Refresh Cookie Risk (`backend/app/api/routes/auth.py`, `frontend/next.config.ts`, `frontend/src/services/api-client.ts`)**
   - `_set_auth_cookies` uses `samesite="lax"`, `path="/api/auth"`. If `NEXT_PUBLIC_API_URL` points to a different domain (e.g. `https://pulsecamp-api.onrender.com/api`) instead of using `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN` Next.js rewrite, browsers may block `SameSite=Lax` cookies on cross-site `fetch(..., { credentials: "include" })`.
4. **Redis Not Enforced in Production Validation (`backend/app/core/config.py`, `backend/app/core/rate_limit.py`, `backend/app/services/realtime_service.py`)**
   - `SCHCMS_REDIS_URL` defaults to `""` and is not required by `_validate_non_dev_security_posture` in `production`. If omitted, rate limiting and SSE silently fall back to single-process in-memory stores.
5. **Ephemeral Analytics Export Storage & Missing Worker Service (`render.yaml`, `backend/Dockerfile`, `backend/app/workers/sms_worker.py`)**
   - `analytics_reports_dir` (`private_storage/analytics_reports`) uses container-local disk (lost on redeploy/restart). `sms_worker.py` is not started by `Dockerfile` or `render.yaml`.

---

## 5. Medium / Low-Priority Improvements

- **Alembic in `Dockerfile` `CMD`:** Running `alembic upgrade head` inside container `CMD` works for `--workers 1` single-replica deploys, but multi-replica rollouts should run migrations as a pre-deploy release job.
- **Render `plan: free` & `SCHCMS_AI_PROVIDER=mock` (`render.yaml`):** Free-tier instances sleep after inactivity and have ephemeral disk; upgrade plan for production and configure `SCHCMS_AI_PROVIDER` (`gemini`/`openai`) + `SCHCMS_AI_API_KEY` if live AI assistant responses are desired.
- **CORS / TrustedHost (`backend/app/main.py`):** Add `TrustedHostMiddleware` (or enforce allowed hosts at ingress) and verify `SCHCMS_CORS_ORIGINS` is restricted to the exact production frontend origin(s).
- **Redis client shutdown (`backend/app/main.py`, `rate_limit.py`, `realtime_service.py`):** Close cached `redis.asyncio.Redis` clients in `lifespan` shutdown alongside `dispose_engine()`.
- **Local `npm audit --omit=dev` advisories:** Pre-existing `cross-spawn` and `postcss` (via `next`) advisories noted in STEP 02C should be tracked for Next.js minor/major upgrades.
- **Working tree cleanup:** Untracked local `STEP_02*.md` and `STEP_03*.md` reports remain in the workspace root (ignored/uncommitted, harmless to deployment, but should be cleaned or archived before merging to `main`).

---

## 6. Audit Area Breakdown (1–16)

### Area 1 — Git Branch, Commit & Working-Tree Status
- **Status:** `PASS`
- **Evidence:** `git branch --show-current` → `integration/production-ready`; `git log -n 3 --oneline` → `a62644a` (HEAD); `git status --short` shows zero modified tracked files and only untracked `STEP_02*.md` / `STEP_03*.md` reports; `.gitignore` ignores `.env`, `backend/.env`, `frontend/.env.local`, `*.db`, `private_storage/`, `test-results/`.
- **Identified Risks:** Untracked audit reports in root workspace.
- **Recommended Action:** Keep `.env` and `*.db` untracked; optionally archive or commit reports separately if desired.
- **Change Required Before Deployment:** No.

### Area 2 — Frontend Production Build & Deployment Configuration
- **Status:** `PASS`
- **Evidence:** `frontend/next.config.ts` enables `reactStrictMode: true`, optional `/api/:path*` rewrite via `BACKEND_API_ORIGIN`, and security headers; `frontend/src/constants/theme.ts` reads `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_APP_NAME`; CI job `143497335414` (`format:check`, `lint`, `typecheck`, `vitest`, `next build` with 88 routes) passed on `a62644a`.
- **Identified Risks:** `NEXT_PUBLIC_API_URL` is inlined at build time; if not set to `/api` with `BACKEND_API_ORIGIN` (or a same-site API subdomain), cross-origin cookies can fail.
- **Recommended Action:** Configure `NEXT_PUBLIC_API_URL=/api` and `BACKEND_API_ORIGIN=<backend_origin>` in Vercel/frontend host.
- **Change Required Before Deployment:** Configuration only (no code change required if using `BACKEND_API_ORIGIN` rewrite).

### Area 3 — FastAPI Backend Production Configuration
- **Status:** `WARNING`
- **Evidence:** `backend/app/main.py` disables `/openapi.json`, `/docs`, and `/redoc` when `app_env == "production"`; `backend/app/core/config.py` `_validate_non_dev_security_posture` enforces non-default `SCHCMS_JWT_SECRET_KEY` (>=32 chars), non-default `SCHCMS_FIELD_ENCRYPTION_KEY`, `SCHCMS_COOKIE_SECURE=True`, and rejects `SCHCMS_SMS_PROVIDER=console` in `staging`/`production`.
- **Identified Risks:** `Settings.debug` defaults to `True` in `config.py` (must be set `SCHCMS_DEBUG=false` in env, already done in `render.yaml`); `backend/Dockerfile` omits `--proxy-headers`.
- **Recommended Action:** Ensure `SCHCMS_DEBUG=false` in production env and add `--proxy-headers` to Uvicorn command.
- **Change Required Before Deployment:** Yes (Uvicorn `--proxy-headers` flag recommended before production traffic).

### Area 4 — PostgreSQL Connection & Alembic Migration Readiness
- **Status:** `PASS`
- **Evidence:** `backend/app/db/session.py` (`normalize_asyncpg_url_and_connect_args`, `build_async_engine`) normalizes `postgres://`/`postgresql://` and `?sslmode=require` to `connect_args={"ssl": ssl.create_default_context()}`, configures `pool_pre_ping=True`, `pool_size=10`, `max_overflow=20`, and disposes engine in `lifespan` (`main.py`). Migrations `0001`–`0020` verified clean on PostgreSQL 16 in CI (`143497334979`) and local PG16 (`test_alembic_upgrade_head_empty_db_no_drift`).
- **Identified Risks:** `Dockerfile` runs `alembic upgrade head` inside web `CMD` (unsafe for concurrent multi-replica startup).
- **Recommended Action:** Keep `--workers 1` / single replica if using `Dockerfile` as-is, or move `alembic upgrade head` to a release/pre-deploy step for multi-replica scaling.
- **Change Required Before Deployment:** No (for single-instance deploy); Yes if scaling to multiple replicas.

### Area 5 — Redis Configuration & Production Dependency Requirements
- **Status:** `WARNING`
- **Evidence:** `backend/app/core/rate_limit.py` (`RateLimiterRouter`) and `backend/app/services/realtime_service.py` use Redis when `SCHCMS_REDIS_URL` is non-empty; `backend/pyproject.toml` pins `redis>=5.0.0,<6.0.0`.
- **Identified Risks:** `SCHCMS_REDIS_URL` defaults to `""` and is not enforced by `_validate_non_dev_security_posture` in `config.py`; Redis connections are not explicitly closed in `lifespan` shutdown.
- **Recommended Action:** Provision managed Redis 7 (with TLS `rediss://` in production) and set `SCHCMS_REDIS_URL`; optionally require `SCHCMS_REDIS_URL` in production validation.
- **Change Required Before Deployment:** Configuration required (`SCHCMS_REDIS_URL` must be set in production).

### Area 6 — JWT Authentication, RBAC & Session Security
- **Status:** `PASS`
- **Evidence:** `backend/app/core/security.py` uses Argon2id (`time_cost=2, memory_cost=65536, parallelism=2`), HS256 JWT (`access_token_expire_minutes=15`) with `typ="access"`, `jti`, and `ver` (`token_version`). `backend/app/auth/dependencies.py` enforces `token_version` match, `AccountStatus` checks, `require_roles`, `require_verified_doctor`, `require_approved_organizer`, and constant-time `verify_csrf_double_submit`. `auth_service.py` uses rotating `RefreshSession` families.
- **Identified Risks:** `SameSite=Lax` cookies require same-origin proxy or same-site domain architecture.
- **Recommended Action:** Use Next.js `BACKEND_API_ORIGIN` rewrite (same origin) or same parent domain.
- **Change Required Before Deployment:** Architecture/env alignment only.

### Area 7 — Encryption & Sensitive Health-Data Handling
- **Status:** `PASS`
- **Evidence:** `backend/app/core/security.py` implements AES-256-GCM with versioned envelope (`ENC1:<key_id>:...`) and `field_encryption_previous_keys` key-rotation support. `backend/app/core/config.py` blocks the all-zero `AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=` key in `staging`/`production`.
- **Identified Risks:** Key loss or uncoordinated rotation without `SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS` would make historical encrypted PHI/PII unreadable.
- **Recommended Action:** Back up `SCHCMS_FIELD_ENCRYPTION_KEY` in a secret manager and preserve prior keys in `SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS` during rotation.
- **Change Required Before Deployment:** Operational key-management practice only.

### Area 8 — SMS & Email Provider Configuration
- **Status:** `FAIL` (Email SMTP auth missing) / `WARNING` (SMS worker deployment)
- **Evidence:**
  - `backend/app/services/email_service.py`: `smtplib.SMTP(...)` has no `login()` support, `Settings` has no `smtp_username`/`smtp_password`, `smtp_enabled` is unused, `OSError` is silently ignored, and `self.outbox` grows unbounded in RAM.
  - `backend/app/core/config.py`: `sms_provider=console` is blocked in `staging`/`production`; `msg91` requires 12 DLT/template/hash settings (`SCHCMS_SMS_MSG91_AUTH_KEY`, `SCHCMS_SMS_PHONE_HASH_KEY` >=32 bytes, etc.). `backend/app/workers/sms_worker.py` is a separate process not launched by `Dockerfile` or `render.yaml`.
- **Identified Risks:** Production email verification and password reset will fail against authenticated SMTP servers (or silently drop errors) and leak memory via `outbox`. SMS delivery will not run unless a separate worker is deployed with MSG91 credentials.
- **Recommended Action:** Add SMTP authentication (`SCHCMS_SMTP_USERNAME`, `SCHCMS_SMTP_PASSWORD`), honor `smtp_enabled`, log SMTP failures, and disable `outbox` retention outside `app_env == "test"`. Deploy `python -m app.workers.sms_worker` as a separate worker service if `SCHCMS_SMS_WORKER_ENABLED=true`.
- **Change Required Before Deployment:** **Yes** (if email verification / password reset is enabled in production).

### Area 9 — CORS, CSRF, Trusted Hosts, HTTPS & Security Headers
- **Status:** `WARNING`
- **Evidence:** `backend/app/main.py` configures `CORSMiddleware` from `settings.cors_origins` with `allow_credentials=True`; `backend/app/middleware/request_id.py` sets `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Permitted-Cross-Domain-Policies: none`, `Cache-Control: no-store` on `/api/*`, and `Strict-Transport-Security` when `cookie_secure=True`. `frontend/next.config.ts` sets matching security headers.
- **Identified Risks:** No `TrustedHostMiddleware` in `main.py`; no `Content-Security-Policy` header in `next.config.ts`.
- **Recommended Action:** Restrict `SCHCMS_CORS_ORIGINS` strictly to production origin(s), enforce HTTPS at ingress, and consider adding `TrustedHostMiddleware` + CSP.
- **Change Required Before Deployment:** Env configuration required (`SCHCMS_CORS_ORIGINS`); code hardening recommended.

### Area 10 — Dockerfiles & Docker Compose Production Suitability
- **Status:** `WARNING`
- **Evidence:** `backend/Dockerfile` uses `python:3.12-slim`, non-root `appuser`, `HEALTHCHECK` on `/healthz`, and `alembic upgrade head && uvicorn ... --workers 1`. `docker-compose.yml` defines `postgres:16-alpine`, `minio/minio:latest`, and `axllent/mailpit:latest` for local development only. No `frontend/Dockerfile` exists.
- **Identified Risks:** `docker-compose.yml` uses default dev credentials (`schcms_dev_password_change_me`, `minioadmin`) and Mailpit, and is unsuitable for production as-is. `backend/Dockerfile` lacks `--proxy-headers`.
- **Recommended Action:** Use `backend/Dockerfile` only for the API container (with `--proxy-headers` added) and deploy frontend on Vercel (or add a dedicated Next.js production Dockerfile). Do not use `docker-compose.yml` in production.
- **Change Required Before Deployment:** Yes (add `--proxy-headers` to `backend/Dockerfile` `CMD` or override command).

### Area 11 — Environment Variables: Required, Optional & Unsafe Defaults
- **Status:** `PASS` (with env discipline)
- **Evidence:** `backend/app/core/config.py` enforces production validation on `SCHCMS_JWT_SECRET_KEY`, `SCHCMS_FIELD_ENCRYPTION_KEY`, `SCHCMS_COOKIE_SECURE`, and `SCHCMS_SMS_PROVIDER`; `.env.example`, `backend/.env.example`, `frontend/.env.example`, and `render.yaml` exist.
- **Identified Risks:** `SCHCMS_DEBUG` defaults to `True` and `SCHCMS_REDIS_URL` defaults to `""` in `config.py`.
- **Recommended Action:** Explicitly set `SCHCMS_APP_ENV=production`, `SCHCMS_DEBUG=false`, `SCHCMS_COOKIE_SECURE=true`, and `SCHCMS_REDIS_URL` in production.
- **Change Required Before Deployment:** Configuration only.

### Area 12 — File/Object Storage & Backup/Restore Strategy
- **Status:** `WARNING`
- **Evidence:** `backend/app/services/storage_service.py` implements `S3CompatibleStorageAdapter` (SigV4 over `httpx`) for clinical documents when `SCHCMS_STORAGE_BACKEND=s3`, with path-traversal validation (`validate_storage_key`). `render.yaml` sets `SCHCMS_STORAGE_BACKEND=s3`.
- **Identified Risks:** `analytics_reports_dir` (`private_storage/analytics_reports`) writes report exports to local disk (ephemeral in containers). No automated PostgreSQL or S3 backup/restore scripts exist in the repository.
- **Recommended Action:** Use managed PostgreSQL automated backups/PITR + S3/R2 bucket versioning; treat `analytics_reports_dir` as ephemeral cache or migrate exports to S3/R2.
- **Change Required Before Deployment:** Operational backup configuration required; report-export S3 migration recommended.

### Area 13 — Logging, Monitoring, Health Checks & Error Handling
- **Status:** `WARNING`
- **Evidence:** `backend/app/main.py` includes `/healthz` and an unhandled exception handler logging `request.method`, `request.url.path`, and `type(exc).__name__` (without leaking stack traces/PHI to clients); `backend/app/api/routes/health.py` exposes `/api/health` and `/api/health/database` (`SELECT 1`, returning `503` if DB unreachable).
- **Identified Risks:** No structured JSON logging configuration, no `/healthz` Redis check, and `EmailService` silently catches `OSError` without logging.
- **Recommended Action:** Configure structured logging/error tracking (e.g. Sentry without PHI) and log SMTP failures.
- **Change Required Before Deployment:** Recommended (especially SMTP error logging).

### Area 14 — API / Frontend Integration & Deployment Compatibility
- **Status:** `PASS` (with proxy configuration)
- **Evidence:** `frontend/src/services/api-client.ts` sends `credentials: "include"`, `Authorization: Bearer ...`, and `X-CSRF-Token` from `schcms_csrf` cookie. `frontend/next.config.ts` supports `/api/:path*` rewrite to `BACKEND_API_ORIGIN`. End-to-end flows verified in CI (`143498612929`).
- **Identified Risks:** Cross-domain deployment without `BACKEND_API_ORIGIN` rewrite risks `SameSite=Lax` cookie rejection.
- **Recommended Action:** Deploy frontend with `NEXT_PUBLIC_API_URL=/api` and `BACKEND_API_ORIGIN=https://<api-host>`.
- **Change Required Before Deployment:** Deployment env configuration.

### Area 15 — External Dependencies & Third-Party Service Requirements
- **Status:** `PASS`
- **Evidence:** `backend/pyproject.toml` and `frontend/package.json` declare clean, bounded dependencies. Production services required: PostgreSQL 16, Redis 7, S3/R2-compatible object storage, SMTP provider (for email verification/reset), optional MSG91 (for Indian DLT SMS), optional Gemini/OpenAI API key (falls back to `mock`).
- **Identified Risks:** None beyond external service credential provisioning.
- **Recommended Action:** Provision managed PostgreSQL 16, Redis 7, S3/R2, and SMTP before go-live.
- **Change Required Before Deployment:** Infrastructure provisioning.

### Area 16 — Known Limitations & Unresolved Production Risks
- **Status:** `WARNING`
- **Evidence:**
  1. `render.yaml` specifies `plan: free` (sleep/spin-down latency and ephemeral disk).
  2. `EmailService` lacks SMTP auth and retains `outbox` in memory.
  3. `backend/Dockerfile` omits `--proxy-headers` for Uvicorn.
  4. `analytics_reports` uses local disk instead of S3/R2.
  5. `npm audit --omit=dev` has pre-existing `cross-spawn` / `postcss` advisories via `next`.
  6. CI per-test retry counts on `a62644a` could not be inspected from unauthenticated GitHub logs (jobs passed and skipped failure artifacts).

---

## 7. Required Environment Variables (Names Only)

### Backend (`SCHCMS_*`)
- **Required in Production:**
  - `SCHCMS_APP_ENV` (`production`)
  - `SCHCMS_DEBUG` (`false`)
  - `SCHCMS_COOKIE_SECURE` (`true`)
  - `SCHCMS_DATABASE_URL`
  - `SCHCMS_REDIS_URL`
  - `SCHCMS_JWT_SECRET_KEY`
  - `SCHCMS_FIELD_ENCRYPTION_KEY`
  - `SCHCMS_FIELD_ENCRYPTION_KEY_ID`
  - `SCHCMS_FRONTEND_URL`
  - `SCHCMS_CORS_ORIGINS`
  - `SCHCMS_STORAGE_BACKEND` (`s3`)
  - `SCHCMS_S3_ENDPOINT_URL`
  - `SCHCMS_S3_BUCKET_NAME`
  - `SCHCMS_S3_ACCESS_KEY`
  - `SCHCMS_S3_SECRET_KEY`
  - `SCHCMS_S3_REGION`
- **Optional / Feature-Specific:**
  - `SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS` (key rotation)
  - `SCHCMS_SMTP_HOST`, `SCHCMS_SMTP_PORT`, `SCHCMS_SMTP_FROM_EMAIL`, `SCHCMS_SMTP_USE_TLS`, `SCHCMS_SMTP_ENABLED`
  - `SCHCMS_SMS_PROVIDER` (`""` or `"msg91"`), `SCHCMS_SMS_MSG91_AUTH_KEY`, `SCHCMS_SMS_MSG91_SENDER_ID`, `SCHCMS_SMS_WEBHOOK_SECRET`, `SCHCMS_SMS_PHONE_HASH_KEY`, `SCHCMS_SMS_TEMPLATE_*`, `SCHCMS_SMS_WORKER_ENABLED`
  - `SCHCMS_AI_PROVIDER`, `SCHCMS_AI_API_KEY`, `SCHCMS_AI_MODEL`

### Frontend
- `NEXT_PUBLIC_API_URL` (recommended `/api` when using `BACKEND_API_ORIGIN` rewrite)
- `NEXT_PUBLIC_APP_NAME`
- `BACKEND_API_ORIGIN` (server-side origin for `next.config.ts` `/api/:path*` rewrite)

---

## 8. Recommended Deployment Architecture

- **Frontend:** Vercel (or Next.js Node host) with `NEXT_PUBLIC_API_URL=/api` and `BACKEND_API_ORIGIN=https://<backend-api-domain>` so auth cookies (`schcms_refresh`, `schcms_csrf`) remain first-party same-origin.
- **Backend API:** Containerized FastAPI (`backend/Dockerfile`) on Render (Starter/Standard, not `free`) / Fly.io / ECS running with `--proxy-headers` behind TLS-terminating ingress.
- **Database:** Managed PostgreSQL 16 (e.g., Neon, Supabase, RDS) with SSL (`?sslmode=require`) and automated daily backups / PITR.
- **Cache / Rate Limit / PubSub:** Managed Redis 7 (e.g., Upstash, Render Redis, ElastiCache) with TLS (`rediss://`).
- **Object Storage:** Cloudflare R2 or AWS S3 (`SCHCMS_STORAGE_BACKEND=s3`) with bucket versioning enabled.
- **Optional Background Worker:** Separate worker service running `python -m app.workers.sms_worker` if `SCHCMS_SMS_WORKER_ENABLED=true`.

---

## 9. Prioritized Remediation Plan

1. **Before Go-Live (P0 — Mandatory):**
   - Update `EmailService` (`backend/app/services/email_service.py` + `config.py`) to support `SCHCMS_SMTP_USERNAME` / `SCHCMS_SMTP_PASSWORD`, honor `smtp_enabled`, log SMTP failures, and restrict in-memory `outbox` retention to `app_env == "test"`.
   - Add `--proxy-headers` (and appropriate `--forwarded-allow-ips`) to `backend/Dockerfile` Uvicorn `CMD` so per-IP rate limiting and audit logs record real client IPs behind cloud load balancers.
   - Configure `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN` on the frontend host, and set all required production env vars (`SCHCMS_DEBUG=false`, `SCHCMS_REDIS_URL`, `SCHCMS_STORAGE_BACKEND=s3`, strong JWT/AES keys).
2. **Short-Term Hardening (P1):**
   - Enforce non-empty `SCHCMS_REDIS_URL` when `app_env in ("staging", "production")` (or explicitly warn), and close Redis clients in `lifespan` shutdown.
   - Move `alembic upgrade head` out of web container `CMD` into a pre-deploy release step if scaling past 1 replica.
   - Store analytics report exports in S3/R2 instead of local `private_storage/analytics_reports` (or upgrade away from ephemeral disk).
   - Add `TrustedHostMiddleware` and `Content-Security-Policy` headers.
3. **Ongoing Maintenance (P2):**
   - Upgrade Next.js to resolve `cross-spawn` / `postcss` audit advisories and add a dedicated `sms_worker` service definition to `render.yaml` if SMS delivery is enabled.

---

**Audit complete. Stopping here for your approval before implementing any STEP 04 fixes.**
