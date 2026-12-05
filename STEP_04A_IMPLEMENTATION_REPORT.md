# STEP 04A — Implementation Report

**Project:** PulseCamp Health — Smart Community Health Camp Management System  
**Branch:** `integration/production-ready` (base commit `a62644a8cbc529a84807834f3152ef472c066b96`)  
**Status:** Implemented and verified locally. **No commit, push, or deployment occurred.**

---

## 1. Files Changed / Added

| Status | File | Summary |
| :--- | :--- | :--- |
| Modified | `backend/app/core/config.py` | Added `smtp_username: str = ""` and `smtp_password: str = ""` (`SCHCMS_SMTP_USERNAME`, `SCHCMS_SMTP_PASSWORD`) |
| Modified | `backend/app/services/email_service.py` | Restricted `outbox` retention to `app_env == "test"`, honored `smtp_enabled`, added `client.login(...)` when `smtp_username` is set, and logged `(smtplib.SMTPException, OSError)` by exception class name only |
| Modified | `backend/app/services/delivery_adapter.py` | Added `client.login(...)` when `smtp_username` is set and safe `(smtplib.SMTPException, OSError)` handling (`failure_detail=type(exc).__name__`) |
| Modified | `backend/Dockerfile` | Added `--proxy-headers --forwarded-allow-ips "${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}"` to `CMD` |
| Modified | `.env.example` | Documented `SCHCMS_SMTP_ENABLED`, `SCHCMS_SMTP_USERNAME`, `SCHCMS_SMTP_PASSWORD`, and `UVICORN_FORWARDED_ALLOW_IPS=127.0.0.1` |
| Modified | `backend/.env.example` | Documented `SCHCMS_SMTP_USERNAME`, `SCHCMS_SMTP_PASSWORD`, and `UVICORN_FORWARDED_ALLOW_IPS=127.0.0.1` |
| Added | `backend/tests/test_step04a_production_hardening.py` | Added 7 backend regression tests for SMTP auth, Mailpit fallback, `smtp_enabled=False`, test-only outbox, safe exception logging, delivery adapter, and `Dockerfile` proxy config |
| Added | `frontend/src/__tests__/api-routing.test.ts` | Added 2 frontend regression tests for `NEXT_PUBLIC_API_URL=/api`, `credentials: "include"`, `X-CSRF-Token`, and server-side `BACKEND_API_ORIGIN` rewrites |

---

## 2. Exact Changes Implemented

### 2.1 SMTP Authentication & Email Reliability
- **`backend/app/core/config.py` (`Settings`):** Added `smtp_username: str = ""` and `smtp_password: str = ""`.
- **`backend/app/services/email_service.py` (`EmailService.send_email`):**
  - Appends to `self.outbox` **only** when `self.settings.app_env == "test"` and returns immediately.
  - In non-test environments, skips socket connection and logs at `INFO` (`smtp_enabled`, `host_configured`) when `not self.settings.smtp_enabled or not self.settings.smtp_host.strip()`.
  - Connects via `smtplib.SMTP(host, port, timeout=5)`, calls `client.starttls()` when `smtp_use_tls` is `True`, calls `client.login(smtp_username, smtp_password)` only when `smtp_username.strip()` is non-empty (preserving unauthenticated Mailpit), and catches `(smtplib.SMTPException, OSError)` logging only `type(exc).__name__`.
- **`backend/app/services/delivery_adapter.py` (`deliver_email_notification`):** Calls `client.login(cfg.smtp_username, cfg.smtp_password)` when `cfg.smtp_username.strip()` is non-empty and catches `(smtplib.SMTPException, OSError)` returning `DeliveryStatus.FAILED`, `failure_category="SMTP_CONNECTION_ERROR"`, `failure_detail=type(exc).__name__`.

### 2.2 Secure Reverse-Proxy Client IP Handling
- **`backend/Dockerfile`:**
  ```dockerfile
  CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips \"${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}\""]
  ```
- **Resulting command with default env:**
  `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1 --proxy-headers --forwarded-allow-ips "127.0.0.1"`
- Never defaults to `*`; production deployments must set `UVICORN_FORWARDED_ALLOW_IPS` to the hosting platform's actual trusted proxy IP or CIDR.

### 2.3 Same-Origin API & Cookie Routing
- Confirmed `frontend/next.config.ts` rewrites `/api/:path*` → `${BACKEND_API_ORIGIN}/api/:path*` only when server-side `BACKEND_API_ORIGIN` is set, and all frontend service modules use `APP_META.apiBaseUrl` (`NEXT_PUBLIC_API_URL=/api`).
- Verified via `frontend/src/__tests__/api-routing.test.ts` without exposing `BACKEND_API_ORIGIN` to browser code or altering cookie/CSRF/JWT/RBAC behavior.

---

## 3. Security Considerations

- **No credential or PII leakage:** `EmailService` logs only `type(exc).__name__` on SMTP failure; recipient addresses, passwords, bodies, and verification/reset tokens are never logged or retained in `outbox` outside `app_env == "test"`.
- **No wildcard proxy trust:** Defaulting `UVICORN_FORWARDED_ALLOW_IPS` to `127.0.0.1` prevents `X-Forwarded-For` spoofing by arbitrary direct callers.
- **First-party cookies:** `schcms_refresh` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`) and `schcms_csrf` (`SameSite=Lax`, `Path=/`) remain scoped to the frontend origin when `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN` is configured.
- **Local `.env` / `backend/.env`:** Not modified, deleted, or staged.

---

## 4. Tests Executed and Actual Results

| Check | Command | Actual Result |
| :--- | :--- | :--- |
| **Backend Ruff** | `cd backend; .\.venv\Scripts\ruff.exe check .` | `All checks passed!` |
| **Alembic Head** | `cd backend; .\.venv\Scripts\python.exe -m alembic heads` | `0020_pg_enum_and_index_fixes (head)` |
| **Backend Pytest (PG16 + Redis 7)** | `pytest -q` against `pulsecamp-step02-pg16/schcms_step02_test` + `pulsecamp-step02-redis7` with `os.environ['SCHCMS_SMS_PROVIDER']=''` | **`72 passed, 3 warnings in 312.59s (0:05:12)`** (0 failed, 0 skipped; includes all 7 new tests in `test_step04a_production_hardening.py`) |
| **Frontend Prettier** | `cd frontend; npm run format:check` | `All matched files use Prettier code style!` |
| **Frontend ESLint** | `cd frontend; npm run lint` | `✔ No ESLint warnings or errors` |
| **Frontend TypeScript** | `cd frontend; npm run typecheck` | Exited `0` |
| **Frontend Vitest** | `cd frontend; npx vitest run --maxWorkers=1` | **`17 test files passed (17), 46 tests passed (46)`** (includes 2 new tests in `api-routing.test.ts`) |
| **Frontend Production Build** | `cd frontend; npm run build` | Exited `0` (`88` routes built) |

*(Note: `npm run format:check`, `npm run lint`, `npm run typecheck`, and `npm run build` ran after all `frontend/src/` and `api-routing.test.ts` changes; `npx vitest run --maxWorkers=1` was then re-run standalone without contention and passed `17/17` files, `46/46` tests.)*

---

## 5. Remaining Limitations

- Outbound TCP SMTP ports (`25`, `465`, `587`) may still be blocked by free-tier PaaS hosts (e.g., Render free tier), in which case an HTTPS port `443` transactional email API adapter would be required.
- `UVICORN_FORWARDED_ALLOW_IPS` must be explicitly configured to the chosen host's trusted proxy IP/CIDR at deployment time.
- Live Docker container build/run of `backend/Dockerfile` was not executed locally in this step (verified via `test_dockerfile_proxy_headers_configuration_is_loopback_safe` inspection).

---

## 6. Git Status & Changed-File Summary

`git diff --check`: exited `0`  
`git diff --stat`:
```text
 .env.example                             |  6 ++++++
 backend/.env.example                     |  5 +++++
 backend/Dockerfile                       |  4 +++-
 backend/app/core/config.py               |  2 ++
 backend/app/services/delivery_adapter.py |  8 ++++---
 backend/app/services/email_service.py    | 37 +++++++++++++++++++++-----------
 6 files changed, 46 insertions(+), 16 deletions(-)
```
Untracked test files added:
- `backend/tests/test_step04a_production_hardening.py`
- `frontend/src/__tests__/api-routing.test.ts`

---

## 7. Commit, Push & Deployment Confirmation

- **No `git commit`, `git push`, branch change, `.env` edit, or deployment was performed.**
- Stopping here and awaiting your approval before committing or pushing.
