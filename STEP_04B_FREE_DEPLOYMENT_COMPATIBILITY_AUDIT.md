# STEP 04B — Free Deployment Compatibility Audit (₹0-Cost Plan)

**Project:** PulseCamp Health — Smart Community Health Camp Management System  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp`  
**Branch:** `integration/production-ready`  
**Latest Verified Commit:** `a34527b695e1dd678ea7abcf8f0c0311bee301c4` (`a34527b`)  
**Audit Mode:** Inspection Only (no code edited, no accounts created, no resources provisioned, no secrets exposed)  
**Audit Date:** `2026-12-02`

> [!WARNING]
> **Patient Data & Compliance Notice:** This application handles patient-related health information (medical records, prescriptions, vitals, registrations). **Use synthetic/demo data only** on free-tier hosting until paid/compliant infrastructure, automated long-term backups, privacy agreements, and security controls are validated.

---

## 1. Project Architecture Findings

- **Frontend (`frontend/`):** Next.js 15 App Router (`react` 19, `next build` produces 88 routes). All 9 service modules route through `APP_META.apiBaseUrl` (`NEXT_PUBLIC_API_URL`), and `frontend/next.config.ts` supports a server-side `/api/:path*` rewrite to `BACKEND_API_ORIGIN` so `SameSite=Lax` auth cookies (`schcms_refresh`, `schcms_csrf`) remain first-party.
- **Backend (`backend/`):** FastAPI + Uvicorn (`backend/Dockerfile`, non-root `appuser`, `HEALTHCHECK` on `/healthz`), running `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips "${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}"`.
- **Database (`backend/app/db/session.py`, `alembic/`):** PostgreSQL 16 via `asyncpg` (`pool_size=10`, `max_overflow=20`, `pool_pre_ping=True`). `normalize_asyncpg_url_and_connect_args()` automatically normalizes `postgres://`/`postgresql://` and `?sslmode=require` + `channel_binding` for Neon/Supabase. Migrations `0001`–`0020` verified clean.
- **Redis (`rate_limit.py`, `realtime_service.py`):** Used for sliding-window auth rate limiting and per-user SSE notification pub/sub when `SCHCMS_REDIS_URL` is configured (supports `rediss://` TLS).
- **Storage (`storage_service.py`, `config.py`):** Clinical documents support `SCHCMS_STORAGE_BACKEND=s3` (SigV4 over `httpx`). However, `SCHCMS_ANALYTICS_REPORTS_DIR` (`private_storage/analytics_reports`) writes generated exports to local disk.
- **Email & SMS (`email_service.py`, `delivery_adapter.py`, `sms_worker.py`):**
  - Email uses `smtplib.SMTP` (requires outbound TCP `25`/`465`/`587`) when `SCHCMS_SMTP_ENABLED=true`.
  - SMS worker (`app/workers/sms_worker.py`) is a separate background process (not launched by `Dockerfile` or `render.yaml`) and `SCHCMS_SMS_PROVIDER=msg91` requires Indian DLT registration and paid credits.

---

## 2. Required Services & Dependencies

| Component | Purpose | Mandatory for Demo? | Free-Tier Compatible? |
| :--- | :--- | :--- | :--- |
| **Next.js Frontend Host** | UI, SSR, `/api/:path*` same-origin proxy | Yes | **Yes** (Vercel Hobby) |
| **FastAPI Backend Host** | REST API, JWT/RBAC, Alembic migrations | Yes | **Yes, with cold starts** (Render Free) |
| **PostgreSQL 16** | Primary relational database | Yes | **Yes** (Neon Free) |
| **Redis 7** | Auth rate limiting & SSE pub/sub | Recommended | **Yes** (Upstash Free) |
| **S3-Compatible Object Storage** | Encrypted clinical document uploads | Optional (`local` works ephemerally; `s3` needed for persistence) | **Partial** (R2 requires CC; Supabase Storage no CC) |
| **Background SMS Worker** | `app/workers/sms_worker.py` + MSG91 | No (`SCHCMS_SMS_WORKER_ENABLED=false`) | **No** (Render workers are paid; MSG91 is paid) |
| **Outbound SMTP Relay** | Verification & password reset emails | No (`SCHCMS_SMTP_ENABLED=false` for demo) | **No on Render Free** (SMTP ports 25/465/587 blocked) |
| **AI Assistant (`gemini`/`openai`)** | AI Healthcare Assistant | No (`SCHCMS_AI_PROVIDER=mock`) | **Mock is ₹0** (live LLM requires API quota/key) |

---

## 3. Provider Comparison (Verified Free-Tier Limits)

| Provider | Free Tier & Card Required? | Sleep / Expiration Limits | Compute / Storage / Bandwidth | Docker / Worker / Network Restrictions | Project Fit |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Vercel (Hobby)** | **$0 forever**, **No CC** (strictly **non-commercial/personal** use) | No sleep; serverless functions cold-start briefly | 100 GB Fast Data Transfer, 10 GB Origin Transfer, 1M invocations, 4 CPU-hrs/mo, max 300s duration | Runs Next.js SSR + `/api/:path*` rewrites; no persistent background workers; SSE proxy subject to function limits | **Best ₹0 fit** for `frontend/` (demo/non-commercial) |
| **Render (Free Web Service)** | **$0**, **No CC** | **Spins down after 15 min inactivity** (~50–60s cold start); 750 hrs/mo workspace cap | 512 MB RAM-class small compute, ephemeral disk (wiped on sleep/redeploy), 5 GB/mo free workspace bandwidth | Docker supported (`backend/Dockerfile`); **NO Background Workers on free tier**; **SMTP ports 25/465/587 blocked** | **Workable for demo API** with `SCHCMS_SMTP_ENABLED=false`, `SCHCMS_SMS_WORKER_ENABLED=false` |
| **Neon (Free)** | **$0**, **No CC** | **Auto-suspends after 5 min inactivity** (brief wake latency); **6-hour** PITR history window | 1 GB storage/project (20 GB account), 100 CU-hrs/mo (up to 2 CU / 8 GB RAM), 5 GB egress | Standard PostgreSQL 16 + `?sslmode=require` (compatible with `asyncpg` normalizer) | **Best ₹0 fit** for PostgreSQL 16 |
| **Upstash (Free)** | **$0**, **No CC** | Never sleeps; 1 free DB/account | 250 MB storage, **500,000 commands/mo**, 10 GB bandwidth | **TLS (`rediss://`) included**; standard Redis protocol compatible with `redis-py` | **Best ₹0 fit** for Redis 7 |
| **Cloudflare R2 (Free)** | **$0 within quota**, **Credit Card REQUIRED** | No sleep/expiration | 10 GB-mo storage, 1M Class A + 10M Class B ops/mo, $0 egress | S3-compatible SigV4 (`storage_service.py` works); **no hard cap** (overages billed to card) | **Not ₹0 without a card** |
| **Supabase Storage (Alternative)** | **$0**, **No CC** | **Pauses after 7 days of zero requests** (manual unpause) | 1 GB file storage, 500 MB DB, 5 GB/mo egress | Built-in S3-compatible API layer | **Best no-CC ₹0 S3 alternative** for demo docs |

---

## 4. Recommended ₹0-Cost Architecture

- **Frontend:** **Vercel Hobby** (`NEXT_PUBLIC_API_URL=/api`, `BACKEND_API_ORIGIN=https://<render-api>.onrender.com`) — keeps auth/CSRF cookies first-party and hides backend origin from browser JS.
- **Backend API:** **Render Free Web Service** using `backend/Dockerfile` (`render.yaml` already targets `./backend/Dockerfile`, `/healthz`, `SCHCMS_COOKIE_SECURE=true`, `SCHCMS_AI_PROVIDER=mock`).
- **Database:** **Neon Free PostgreSQL 16** (`?sslmode=require`).
- **Redis:** **Upstash Free Redis** (`rediss://...`).
- **Object Storage:** **Supabase Storage Free** (if zero-credit-card strict) OR **Cloudflare R2 Free** (if a card for verification is acceptable), with `SCHCMS_STORAGE_BACKEND=s3`; otherwise `local` ephemeral disk for disposable demos only.
- **Email / SMS / AI:** `SCHCMS_SMTP_ENABLED=false`, `SCHCMS_SMS_PROVIDER=""`, `SCHCMS_SMS_WORKER_ENABLED=false`, `SCHCMS_AI_PROVIDER=mock`.

---

## 5. Exact Environment Variables Needed (Names Only)

### Vercel (Frontend)
- `NEXT_PUBLIC_API_URL` (set to `/api`)
- `NEXT_PUBLIC_APP_NAME` (`PulseCamp Health`)
- `BACKEND_API_ORIGIN` (Render service origin, server-side only)

### Render (Backend API)
- `SCHCMS_APP_ENV` (`production`)
- `SCHCMS_DEBUG` (`false`)
- `SCHCMS_COOKIE_SECURE` (`true`)
- `SCHCMS_DATABASE_URL` (Neon `postgresql+asyncpg://...?sslmode=require`)
- `SCHCMS_REDIS_URL` (Upstash `rediss://...`)
- `SCHCMS_JWT_SECRET_KEY`
- `SCHCMS_FIELD_ENCRYPTION_KEY`
- `SCHCMS_FIELD_ENCRYPTION_KEY_ID` (`k1`)
- `SCHCMS_FRONTEND_URL` (Vercel `https://...` origin)
- `SCHCMS_CORS_ORIGINS` (`["https://<vercel-domain>"]`)
- `SCHCMS_STORAGE_BACKEND` (`s3`)
- `SCHCMS_S3_ENDPOINT_URL`, `SCHCMS_S3_BUCKET_NAME`, `SCHCMS_S3_ACCESS_KEY`, `SCHCMS_S3_SECRET_KEY`, `SCHCMS_S3_REGION`
- `SCHCMS_SMTP_ENABLED` (`false` on Render Free)
- `SCHCMS_SMS_PROVIDER` (`""`), `SCHCMS_SMS_WORKER_ENABLED` (`false`)
- `SCHCMS_AI_PROVIDER` (`mock`)
- `UVICORN_FORWARDED_ALLOW_IPS` (trusted Render proxy CIDR; never `*` unless verified edge-stripped)

---

## 6. Potential Deployment Blockers

1. **Render Free 50–60s cold starts + Neon 5-min wake delay:** First request after 15 minutes idle can exceed `apiRequest` default `timeoutMs = 10000` (10s) in `frontend/src/services/api-client.ts`, causing initial login/page loads to time out until the backend wakes.
2. **Render Free blocks SMTP ports (`25`, `465`, `587`):** Email verification and password reset cannot send via `smtplib.SMTP` on Render Free.
3. **Ephemeral disk on Render Free:** Generated analytics export files (`private_storage/analytics_reports`) disappear on spin-down/redeploy.
4. **Cloudflare R2 requires a credit card:** Fails a strict "zero-card" ₹0 constraint (use Supabase Storage or ephemeral local storage for demo).
5. **Render `render.yaml` vs `UVICORN_FORWARDED_ALLOW_IPS`:** `render.yaml` does not yet define `UVICORN_FORWARDED_ALLOW_IPS` or `SCHCMS_SMTP_ENABLED=false` explicitly.

---

## 7. Security & Privacy Risks

- **Patient Health Data (PHI/PII):** Free tiers (Vercel Hobby, Render Free, Neon Free, Upstash Free) do **not** provide HIPAA/BAA compliance, guaranteed SLA, or long-term PITR backups (Neon Free = 6 hours). **Never store real patient data on free-tier infrastructure.**
- **Proxy Header Trust:** Leaving `UVICORN_FORWARDED_ALLOW_IPS` at `127.0.0.1` causes all Render requests to share the proxy's IP for rate limiting; setting `*` allows IP spoofing if the `.onrender.com` URL is hit directly. Set `UVICORN_FORWARDED_ALLOW_IPS` to Render's internal proxy CIDR.
- **Commercial Terms:** Vercel Hobby prohibits commercial/production clinic operations.

---

## 8. Recommended Deployment Sequence (When Ready)

1. Provision **Neon Free** PostgreSQL 16 project (copy connection string).
2. Provision **Upstash Free** Redis database (copy `rediss://` URL).
3. Provision **Supabase Storage** (no card) or **Cloudflare R2** (card required) bucket for `s3` document storage.
4. Deploy **Render Free Web Service** from `integration/production-ready` (`backend/Dockerfile`), set all `SCHCMS_*` env vars, verify `/healthz` and `/api/health/database`.
5. Deploy **Vercel Hobby** (`frontend/` root directory) with `NEXT_PUBLIC_API_URL=/api` and `BACKEND_API_ORIGIN=<Render URL>`, then update `SCHCMS_FRONTEND_URL` and `SCHCMS_CORS_ORIGINS` on Render to the Vercel URL.
6. Run smoke tests (login, refresh, CSRF, RBAC, camp registration, check-in) with demo accounts only.

---

## 9. Services That Cannot Realistically Run Reliably for Free

- **Continuous SMS Worker (`app/workers/sms_worker.py`) & MSG91 SMS Delivery:** Render Free has no Background Workers; MSG91 requires paid DLT templates and credits.
- **Traditional SMTP Email (`smtplib`):** Blocked on Render Free (`25`/`465`/`587`); requires an HTTPS port-443 API (e.g., Resend free tier) if live email is required.
- **Zero-Cold-Start 24/7 API & Persistent Local Report Exports:** Render Free sleeps after 15 min and wipes local disk.
- **Real-Patient Production Healthcare Hosting:** Requires paid infrastructure, backups, monitoring, and compliance controls.

---

## 10. Final Verdict & Exact Next Deployment Step

**Verdict:** **`READY WITH CONDITIONS`** *(for ₹0 **demo/portfolio/testing** deployment with synthetic data only; **NOT READY** for real patient production data on free tiers).*

**Exact Next Deployment Step:** Decide whether you want to proceed with a **₹0 demo deployment** (Vercel Hobby + Render Free + Neon Free + Upstash Free + `SCHCMS_SMTP_ENABLED=false` + demo data only) — and if so, approve updating `render.yaml` defaults (adding `SCHCMS_SMTP_ENABLED=false`, `SCHCMS_SMS_WORKER_ENABLED=false`, and `UVICORN_FORWARDED_ALLOW_IPS`) before provisioning the free services.
