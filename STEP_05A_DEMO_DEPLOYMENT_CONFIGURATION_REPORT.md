# STEP 05A — Demo Deployment Configuration Report

**Project:** PulseCamp Health  
**Repository:** `https://github.com/Yashwanth-7676/new-smart-community-health-camp`  
**Branch:** `integration/production-ready` (base commit `a34527b695e1dd678ea7abcf8f0c0311bee301c4`)  
**Status:** Configuration updated and verified locally. **No commit, push, or deployment occurred.**

---

## 1. Files Inspected

- `render.yaml`
- `backend/Dockerfile`
- `frontend/next.config.ts`
- `frontend/.env.example`

---

## 2. Files Changed

- **Modified:** `render.yaml` (`+8/-0`) — only this configuration file was modified.

---

## 3. Exact Configuration Changes (`render.yaml`)

Added the following demo defaults under `pulsecamp-api` `envVars` (preserving `dockerfilePath`, `dockerContext`, `healthCheckPath: /healthz`, `SCHCMS_APP_ENV: production`, `SCHCMS_DEBUG: "false"`, `SCHCMS_COOKIE_SECURE: "true"`, `SCHCMS_STORAGE_BACKEND: s3`, and `SCHCMS_AI_PROVIDER: mock`):

```yaml
      - key: SCHCMS_SMTP_ENABLED
        value: "false"
      - key: SCHCMS_SMS_WORKER_ENABLED
        value: "false"
      # Restrictive loopback default: Render uses dynamic internal proxies without a published static CIDR.
      # Only widen UVICORN_FORWARDED_ALLOW_IPS if edge proxy stripping is verified and direct origin bypass is blocked.
      - key: UVICORN_FORWARDED_ALLOW_IPS
        value: "127.0.0.1"
```

- Frontend configuration (`frontend/next.config.ts`) was preserved untouched: `NEXT_PUBLIC_API_URL=/api` + server-only `BACKEND_API_ORIGIN` continues to route `/api/:path*` same-origin without exposing backend origins or secrets to the browser.

---

## 4. Trusted Proxy Decision and Evidence

- **Evidence:** Render's networking documentation confirms that Render routes traffic through Cloudflare and dynamic internal reverse proxies (`X-Forwarded-For`, `True-Client-IP`) and does **not** publish a single static internal proxy CIDR range for `--forwarded-allow-ips`.
- **Decision:** Retained the restrictive loopback default `UVICORN_FORWARDED_ALLOW_IPS="127.0.0.1"` in both `backend/Dockerfile` and `render.yaml` (preserving `--proxy-headers` in `backend/Dockerfile`).
- **Why not `*`:** Setting `--forwarded-allow-ips="*"` allows untrusted direct callers to spoof `X-Forwarded-For` and bypass per-IP rate limiting if the `.onrender.com` origin is reachable directly. Any deployment widening `UVICORN_FORWARDED_ALLOW_IPS` must first verify edge-proxy header stripping and direct-origin access controls.

---

## 5. Tests and Actual Results

| Check | Command | Actual Result |
| :--- | :--- | :--- |
| **YAML Syntax** | `python -c "import yaml; data = yaml.safe_load(open('../render.yaml', encoding='utf-8')); print('YAML_OK', len(data['services'][0]['envVars']))"` | `YAML_OK 20` |
| **Backend Ruff** | `cd backend; .\.venv\Scripts\ruff.exe check .` | `All checks passed!` |
| **Backend Config & Security Tests** | `pytest tests/test_step04a_production_hardening.py tests/test_security_performance_audit.py -q` (with `os.environ['SCHCMS_SMS_PROVIDER']=''`) | **`11 passed, 1 warning in 12.42s`** |
| **Git Diff Whitespace Check** | `git diff --check` | Exited `0` |
| **Secret Scan (`git diff render.yaml`)** | Inspected complete diff | Zero secrets or credentials added |

---

## 6. Remaining Deployment Requirements

- Set `sync: false` secrets/URLs in Render (`SCHCMS_DATABASE_URL`, `SCHCMS_REDIS_URL`, `SCHCMS_FIELD_ENCRYPTION_KEY`, `SCHCMS_FRONTEND_URL`, `SCHCMS_CORS_ORIGINS`, `SCHCMS_S3_*`) and configure `NEXT_PUBLIC_API_URL=/api` + `BACKEND_API_ORIGIN` on Vercel when deploying.
- Use **synthetic/demo data only** on free-tier infrastructure.

---

## 7. Blockers

- **None** for demo configuration. Changes remain uncommitted locally awaiting your approval before committing, pushing, or provisioning external services.
