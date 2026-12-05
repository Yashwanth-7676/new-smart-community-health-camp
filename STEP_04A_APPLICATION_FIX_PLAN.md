# STEP 04A — Focused Production Fix Plan (Read-Only Diagnosis)

**Project:** PulseCamp Health — Smart Community Health Camp Management System  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp`  
**Branch:** `integration/production-ready`  
**Latest Commit:** `a62644a8cbc529a84807834f3152ef472c066b96` (`a62644a`)  
**Mode:** Read-Only Diagnosis & Remediation Plan (no code, `.env`, or branch changes applied)

---

## 1. Exact Files and Functions Involved

### Issue 1 — SMTP Authentication & Email Reliability
- [backend/app/core/config.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/core/config.py#L73-L77): `Settings` (`smtp_host`, `smtp_port`, `smtp_from_email`, `smtp_use_tls`, `smtp_enabled`)
- [backend/app/services/email_service.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/services/email_service.py#L20-L101): `EmailService`, `EmailService.send_email()`, `send_verification_email()`, `send_password_reset_email()`
- [backend/app/services/delivery_adapter.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/services/delivery_adapter.py#L35-L75): `deliver_email_notification()`
- [backend/.env.example](file:///d:/yashwanth%20project/new%20community%20project/backend/.env.example#L49-L54) & [.env.example](file:///d:/yashwanth%20project/new%20community%20project/.env.example#L39-L43): SMTP variable templates
- [backend/tests/conftest.py](file:///d:/yashwanth%20project/new%20community%20project/backend/tests/conftest.py#L159-L179) & [backend/tests/test_advanced_notifications.py](file:///d:/yashwanth%20project/new%20community%20project/backend/tests/test_advanced_notifications.py#L526-L534): `test_mailer` fixture and `deliver_email_notification` tests

### Issue 2 — Reverse-Proxy Client IP Handling
- [backend/Dockerfile](file:///d:/yashwanth%20project/new%20community%20project/backend/Dockerfile#L29): `CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]`
- [backend/app/api/routes/auth.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/api/routes/auth.py#L101-L227): `register()`, `login()`, `resend_verification()`, `forgot_password()` (`request.client.host`)
- [backend/app/auth/dependencies.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/auth/dependencies.py#L98): `require_roles()` audit IP logging (`request.client.host`)

### Issue 3 — Same-Origin API & Cookie Routing
- [frontend/next.config.ts](file:///d:/yashwanth%20project/new%20community%20project/frontend/next.config.ts#L3-L17): `backendApiOrigin`, `rewrites()` (`/api/:path*` → `${backendApiOrigin}/api/:path*`)
- [frontend/src/constants/theme.ts](file:///d:/yashwanth%20project/new%20community%20project/frontend/src/constants/theme.ts#L1-L5): `APP_META.apiBaseUrl` (`process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"`)
- [frontend/src/services/api-client.ts](file:///d:/yashwanth%20project/new%20community%20project/frontend/src/services/api-client.ts#L58-L98): `apiRequest()` (`credentials: "include"`, `X-CSRF-Token` from `schcms_csrf` cookie)
- [frontend/src/services/auth.service.ts](file:///d:/yashwanth%20project/new%20community%20project/frontend/src/services/auth.service.ts#L9-L41): `loginRequest()`, `refreshSessionRequest()`
- [backend/app/api/routes/auth.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/api/routes/auth.py#L46-L85): `_set_auth_cookies()`, `_clear_auth_cookies()` (`schcms_refresh`, `schcms_csrf`, `samesite="lax"`)
- [backend/app/main.py](file:///d:/yashwanth%20project/new%20community%20project/backend/app/main.py#L83-L95): `CORSMiddleware`

---

## 2. Current Implementation & Verified Issues

### Issue 1 — SMTP Authentication & Email Reliability
- **Missing SMTP credentials:** `Settings` defines `smtp_host`, `smtp_port`, `smtp_from_email`, `smtp_use_tls`, and `smtp_enabled`, but has no `smtp_username` or `smtp_password`. Neither `EmailService.send_email()` nor `deliver_email_notification()` calls `client.login(...)`.
- **`smtp_enabled` ignored in `EmailService`:** `EmailService.send_email()` only checks `if self.settings.app_env == "test": return`, then always attempts `smtplib.SMTP(...)` even when `smtp_enabled=False`.
- **Silent exception swallowing:** `EmailService.send_email()` catches `OSError` and returns silently with zero logging (and does not catch `smtplib.SMTPException` such as auth failures).
- **Unbounded in-memory `outbox`:** `self.outbox.append(OutboundEmail(..., token_preview=token_for_test))` runs unconditionally in all environments, retaining email bodies, addresses, and raw verification/reset tokens in process RAM in production.

### Issue 2 — Reverse-Proxy Client IP Handling
- `backend/Dockerfile` starts `uvicorn` without `--proxy-headers` or `--forwarded-allow-ips`.
- Behind any cloud reverse proxy/load balancer (Render, Fly, ALB, Nginx), `request.client.host` is the proxy's socket IP, collapsing all users into a single `login:ip:<proxy>`, `register:<proxy>`, `forgot:<proxy>`, and `resend:<proxy>` rate-limit bucket and losing real client IPs in `auth_audit_logs`.

### Issue 3 — Same-Origin API & Cookie Routing
- `frontend/next.config.ts` already implements the `/api/:path*` rewrite when `BACKEND_API_ORIGIN` is set, and all 9 frontend service modules (`api-client.ts`, `ai.service.ts`, `analytics.service.ts`, `clinical.service.ts`, `communication.service.ts`, `doctor.service.ts`, `organizer.service.ts`, `patient.service.ts`, `prescription.service.ts`) route through `APP_META.apiBaseUrl`.
- However, `render.yaml` and default `.env.example` target cross-origin URLs (`NEXT_PUBLIC_API_URL=http://localhost:8000/api`), whereas `auth.py` sets `samesite="lax"` on `schcms_refresh` (`path="/api/auth"`) and `schcms_csrf` (`path="/"`). Without `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN=<backend origin>` (or same-site subdomains), third-party cookie restrictions can break refresh/CSRF flows.

---

## 3. Minimal Proposed Changes

### Issue 1 — SMTP Authentication & Email Reliability
1. **`backend/app/core/config.py`:** Add optional `smtp_username: str = ""` and `smtp_password: str = ""` to `Settings` (mapped from `SCHCMS_SMTP_USERNAME` and `SCHCMS_SMTP_PASSWORD`).
2. **`backend/app/services/email_service.py`:**
   - Restrict `self.outbox.append(...)` strictly to `if self.settings.app_env == "test":` (preserving all existing tests using `test_mailer.outbox`).
   - When `app_env != "test"`, check `if not self.settings.smtp_enabled or not self.settings.smtp_host.strip():` and log once at `INFO`/`DEBUG` without opening a socket.
   - When `smtp_enabled` is `True`, connect via `smtplib.SMTP(host, port, timeout=5)`, call `client.starttls()` when `smtp_use_tls` is `True`, call `client.login(smtp_username, smtp_password)` when `smtp_username.strip()` is non-empty, and catch `(smtplib.SMTPException, OSError) as exc` logging only `type(exc).__name__` (no credentials, emails, bodies, or tokens).
3. **`backend/app/services/delivery_adapter.py`:** Update `deliver_email_notification()` to also call `client.login(cfg.smtp_username, cfg.smtp_password)` when `cfg.smtp_username.strip()` is set, and catch `(smtplib.SMTPException, OSError)`.
4. **`.env.example` & `backend/.env.example`:** Document `SCHCMS_SMTP_USERNAME=` and `SCHCMS_SMTP_PASSWORD=` as empty placeholders.

### Issue 2 — Reverse-Proxy Client IP Handling
1. **`backend/Dockerfile`:** Update `CMD` to pass `--proxy-headers` controlled by an explicit trusted-proxy list environment variable, defaulting safely to loopback rather than `*`:
   ```dockerfile
   CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers --forwarded-allow-ips ${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}"]
   ```
2. **Trusted-proxy rule:** Never default to `--forwarded-allow-ips="*"`. In cloud deployments (e.g., Render / VPC ingress), set `UVICORN_FORWARDED_ALLOW_IPS` explicitly to the platform's trusted proxy IP/CIDR (e.g. `127.0.0.1` or the private ingress CIDR such as `10.0.0.0/8,172.16.0.0/12` only when direct public bypass of the platform edge is impossible or the edge strips untrusted `X-Forwarded-For`).

### Issue 3 — Same-Origin API & Cookie Routing
- **No code changes required in `frontend/next.config.ts` or `frontend/src/services/api-client.ts`** — the rewrite and `APP_META.apiBaseUrl` wiring are already implemented.
- **Deployment configuration:**
  - Frontend build/runtime env: set `NEXT_PUBLIC_API_URL=/api` and server-only `BACKEND_API_ORIGIN=https://<backend-origin>`.
  - Backend runtime env: set `SCHCMS_FRONTEND_URL=https://<frontend-origin>`, `SCHCMS_CORS_ORIGINS=["https://<frontend-origin>"]`, and `SCHCMS_COOKIE_SECURE=true`.
- **Verification of behavior:**
  - `APP_META.apiBaseUrl` resolves to `"/api"`, so browser requests hit `https://<frontend-origin>/api/...` and never receive `BACKEND_API_ORIGIN` in client JS.
  - Next.js server rewrites `/api/:path*` to `${BACKEND_API_ORIGIN}/api/:path*`. Because `_set_auth_cookies` sets no `Domain` attribute, `schcms_refresh` (`HttpOnly`, `SameSite=Lax`, `Path=/api/auth`) and `schcms_csrf` (`SameSite=Lax`, `Path=/`) bind as first-party cookies on the frontend origin, and `apiRequest()` reads `schcms_csrf` and sends `X-CSRF-Token` cleanly.

---

## 4. Security Implications

- **SMTP credentials & PII:** Never log `smtp_password`, `to_email`, email body, or `token_for_test` on SMTP failure; removing production `outbox` retention eliminates in-memory accumulation of plaintext verification/reset tokens.
- **Proxy header spoofing:** Using `--forwarded-allow-ips="*"` allows any client to spoof `X-Forwarded-For` and evade per-IP auth rate limits; restricting `UVICORN_FORWARDED_ALLOW_IPS` to `127.0.0.1` by default (or the exact ingress CIDR) prevents IP spoofing.
- **Same-origin cookies:** Keeping `SCHCMS_COOKIE_SECURE=true`, `HttpOnly` on `schcms_refresh`, `SameSite=Lax`, and double-submit `X-CSRF-Token` preserves full CSRF and XSS token-theft protection while avoiding third-party cookie blocking. `BACKEND_API_ORIGIN` remains server-only (not `NEXT_PUBLIC_*`).

---

## 5. Required Environment Variable Names Only

- **Issue 1 (Backend):** `SCHCMS_SMTP_ENABLED`, `SCHCMS_SMTP_HOST`, `SCHCMS_SMTP_PORT`, `SCHCMS_SMTP_FROM_EMAIL`, `SCHCMS_SMTP_USE_TLS`, `SCHCMS_SMTP_USERNAME`, `SCHCMS_SMTP_PASSWORD`
- **Issue 2 (Backend Container):** `UVICORN_FORWARDED_ALLOW_IPS`
- **Issue 3 (Frontend + Backend):** `NEXT_PUBLIC_API_URL` (`/api`), `BACKEND_API_ORIGIN`, `SCHCMS_FRONTEND_URL`, `SCHCMS_CORS_ORIGINS`, `SCHCMS_COOKIE_SECURE` (`true`)

---

## 6. Required Tests & Verification Commands

- **New unit tests to add during implementation:**
  1. `EmailService` in `app_env="production"` with `smtp_enabled=False`: no SMTP socket attempted, `outbox` stays empty.
  2. `EmailService` & `deliver_email_notification` with `smtp_username`/`smtp_password`: `SMTP.login(...)` is called, `SMTPException`/`OSError` is caught and logged without exposing secrets/PII.
  3. Uvicorn/FastAPI proxy-header test or startup-config check confirming `UVICORN_FORWARDED_ALLOW_IPS` defaults safely and `auth` rate limiter keys on client IP when trusted proxy forwards `X-Forwarded-For`.
  4. Frontend `next.config.ts` rewrite test/check confirming `/api/:path*` rewrite activates when `BACKEND_API_ORIGIN` is set and `APP_META.apiBaseUrl` uses `/api`.
- **Verification commands (after implementation):**
  - `ruff check backend`
  - `pytest backend/tests -v` (with isolated PG16 + Redis 7 and isolated `.env`)
  - `npm --prefix frontend run format:check && npm --prefix frontend run lint && npm --prefix frontend run typecheck && npm --prefix frontend run test && npm --prefix frontend run build`
  - `npm --prefix frontend run test:e2e` (SQLite and PG16 + Redis 7)

---

## 7. Free-Hosting Compatibility Concerns

- **Outbound SMTP blocked on free tiers:** Many free cloud/PaaS tiers (including Render free web services) block or restrict outbound SMTP ports (`25`, `465`, `587`).
  - **Mitigation / Alternatives:** Use an HTTPS (port `443`) transactional email API adapter (e.g., Resend, Brevo, Postmark, Mailgun, or SES HTTPS API) if SMTP ports are blocked, or set `SCHCMS_SMTP_ENABLED=false` temporarily when email verification is not active.
- **Free-tier sleep & SSE timeouts:** Render `plan: free` spins down after inactivity (15 min), and serverless frontend hosts (e.g., Vercel Hobby) enforce response-streaming timeouts on rewritten `/api/notifications/stream` SSE connections (the frontend should tolerate SSE reconnects or fall back cleanly).

---

## 8. Potential Regressions & Mitigation

- **Existing tests reading `test_mailer.outbox`:** Dozens of backend tests read `mailer.outbox`. Keeping `self.outbox.append(...)` active whenever `app_env == "test"` guarantees 100% backward compatibility.
- **Unauthenticated local Mailpit (`localhost:1025`):** Calling `client.login(...)` only when `smtp_username.strip()` is non-empty preserves unauthenticated Mailpit dev usage.
- **Next.js rewrite SSE/cookie edge cases:** Verify `/api/auth/login`, `/api/auth/refresh`, and `/api/auth/logout` `Set-Cookie` headers pass through Next.js `rewrites()` intact in production staging.

---

## 9. Recommended Implementation Order

1. **Issue 1 (`config.py`, `email_service.py`, `delivery_adapter.py`, `.env.example`):** Add `smtp_username`/`smtp_password`, honor `smtp_enabled`, restrict `outbox` to `test`, add safe error logging, and add unit tests.
2. **Issue 2 (`backend/Dockerfile`):** Add `--proxy-headers --forwarded-allow-ips ${UVICORN_FORWARDED_ALLOW_IPS:-127.0.0.1}` and document `UVICORN_FORWARDED_ALLOW_IPS` in deployment docs/examples.
3. **Issue 3 (Documentation / verification):** Verify `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN` configuration in `frontend/.env.example` / `render.yaml` notes and run full test + build verification.

---

**Read-only diagnosis complete. Awaiting your approval before implementing STEP 04 fixes.**
