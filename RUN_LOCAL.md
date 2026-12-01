# Running PulseCamp Health (SCHCMS) Locally on Windows (PowerShell)

Exact Windows PowerShell instructions to run **PulseCamp Health** locally with real database persistence, Alembic migrations, seeded role accounts, and real authentication.

> **Verification Transparency:**
> - **Verified on this Windows host:** `ruff`; full backend suite on migrated SQLite (`61 passed, 2 skipped`); all SMS provider/worker tests on PostgreSQL 16 (`13 passed`), including the two-worker `SKIP LOCKED` test; frontend format, lint, typecheck, 44 Vitest tests, and production build. Alembic `0001`–`0018` upgraded in the isolated PostgreSQL test database.
> - **Known PostgreSQL suite failures:** Running all backend tests against PostgreSQL 16 produced `20 failed, 42 passed, 1 skipped`. Failures include the existing encrypted QR payload `bytes`/`TEXT` mismatch, migration/model unique-index drift, and a health test asserting the SQLite dialect. The SMS concurrency case passes independently.
> - **UNVERIFIED:** GitHub Actions on this local/unpushed branch, live Redis 7, live MSG91 delivery, DLT template approval, and provider STOP callbacks.

---

## 1. Prerequisites

Ensure the following tools are available in Windows PowerShell:

- **Git** (`git --version`)
- **Python 3.11+** (`python --version`)
- **Node.js 20+** and **npm** (`node --version`; `npm --version`)
- **Docker Desktop** with Compose v2 (`docker --version`; `docker compose version`)

---

## 2. Clone & Check Out Branch

```powershell
git clone https://github.com/Yashwanth-7676/new-smart-community-health-camp.git
Set-Location new-smart-community-health-camp
git checkout ops/local-setup
```

If working in an existing local copy, make sure you are at the repository root:

```powershell
git status
```

---

## 3. Create Python Virtual Environment & Install Backend Dependencies

```powershell
python -m venv backend\.venv
.\backend\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e "backend[dev]"
```

Confirm installation:

```powershell
.\backend\.venv\Scripts\python.exe --version
```

---

## 4. Install Frontend Dependencies

```powershell
npm --prefix frontend install
```

---

## 5. Configure Environment Files & Generate Random Secrets

Copy both example templates:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env.local
```

Generate fresh random values for `SCHCMS_JWT_SECRET_KEY` and `SCHCMS_FIELD_ENCRYPTION_KEY`:

```powershell
.\backend\.venv\Scripts\python.exe backend\scripts\generate_secrets.py
```

Open `backend\.env` and paste the two printed values into `SCHCMS_JWT_SECRET_KEY=...` and `SCHCMS_FIELD_ENCRYPTION_KEY=...`.
Make sure `SCHCMS_DATABASE_URL` in `backend\.env` matches your PostgreSQL container credentials:

```dotenv
SCHCMS_DATABASE_URL=postgresql+asyncpg://schcms:schcms_dev_password_change_me@localhost:5432/schcms
SCHCMS_APP_ENV=development
SCHCMS_COOKIE_SECURE=false
SCHCMS_AI_PROVIDER=mock
```

Confirm `frontend\.env.local` points to your local FastAPI backend:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000/api
NEXT_PUBLIC_APP_NAME=PulseCamp Health
```

---

## 6. Start PostgreSQL 16 with Docker Compose

Start PostgreSQL 16 (and optionally Mailpit for local email capture on port `8025`):

```powershell
docker compose up -d postgres mailpit
docker compose ps
```

Wait until the `schcms-postgres` container shows `(healthy)` before running migrations.

---

## 7. Run Database Migrations (Alembic `0001`–`0018`)

Run Alembic from inside the `backend` directory so relative settings and `alembic.ini` resolve cleanly:

```powershell
Push-Location backend
.\.venv\Scripts\alembic.exe upgrade head
Pop-Location
```

You should see `0001_auth_rbac_schema` through `0018_sms_delivery_phone_verification` applied cleanly.

---

## 8. Seed Local Dev Users (All 5 Roles) & Sample Camp

Run the development seeder (automatically refuses if `SCHCMS_APP_ENV` is `staging` or `production`):

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m scripts.seed_dev
Pop-Location
```

Copy the **one-time randomly generated passwords** printed in the terminal for:

| Role | Seeded Email | Verification / Approval Status |
| :--- | :--- | :--- |
| **Admin** | `dev.admin@pulsecamp.dev` | Active, email verified |
| **Verified Doctor** | `dev.doctor@pulsecamp.dev` | Active, `APPROVED` doctor license (`DEV-MED-1001`) |
| **Approved Organizer** | `dev.organizer@pulsecamp.dev` | Active, `APPROVED` organizer profile |
| **Volunteer** | `dev.volunteer@pulsecamp.dev` | Active, assigned QR Check-In Desk Lead + sample task |
| **Patient** | `dev.patient@pulsecamp.dev` | Active, registered (`DEV-REG-001`) + sample appointment |

To rotate dev passwords later and print new ones:

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m scripts.seed_dev --reset-passwords
Pop-Location
```

---

## 9. Start Backend & Frontend (Two PowerShell Terminals)

**Terminal 1 — FastAPI Backend (`http://localhost:8000`):**

```powershell
Push-Location backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

Quick backend health check in another terminal:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
```

**Terminal 2 — Next.js Frontend (`http://localhost:3000`):**

```powershell
npm --prefix frontend run dev
```

### Optional — run the SMS worker locally

The worker uses the database-backed queue. For local development, the console
provider logs the template key only; it does not send an SMS or log its recipient
or message contents. Set these values in `backend\.env` (or the current
PowerShell session), migrate the database, and run from the backend directory:

```powershell
$env:SCHCMS_SMS_PROVIDER = "console"
$env:SCHCMS_SMS_WORKER_ENABLED = "true"
Push-Location backend
.\.venv\Scripts\python.exe -m app.workers.sms_worker
Pop-Location
```

In another backend terminal, the worker can be stopped with `Ctrl+C`. For
production, configure MSG91 credentials, sender ID, DLT-approved template IDs,
and the phone hash key from a secret manager, then run one or more dedicated
worker processes. See [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) for DLT
registration, privacy controls, and provider setup. Live MSG91 delivery and
provider STOP callbacks are **UNVERIFIED** until tested with an approved account.

---

## 10. Local URLs & Login Flows

- **Landing Page:** `http://localhost:3000/`
- **Login Page (All Roles):** `http://localhost:3000/auth/login`
- **Public Registration:** `http://localhost:3000/auth/register`
- **Role Dashboards (after login):**
  - Admin: `http://localhost:3000/dashboard/admin`
  - Doctor: `http://localhost:3000/dashboard/doctor`
  - Organizer: `http://localhost:3000/dashboard/organizer`
  - Volunteer: `http://localhost:3000/dashboard/volunteer`
  - Patient: `http://localhost:3000/dashboard/patient`
- **Backend OpenAPI / Swagger Docs:** `http://localhost:8000/docs`
- **Mailpit Web Inbox (optional, if started):** `http://localhost:8025`

---

## 11. Running Tests & Linters

```powershell
# Backend lint & pytest
.\backend\.venv\Scripts\ruff.exe check backend
.\backend\.venv\Scripts\python.exe -m pytest backend\tests -q

# Frontend checks
npm --prefix frontend run test
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run build
```

---

## 12. Troubleshooting (Windows PowerShell)

1. **`Activate.ps1 cannot be loaded because running scripts is disabled on this system`**
   Run in your current PowerShell session:
   ```powershell
   Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
   ```
   Or invoke binaries directly (`.\backend\.venv\Scripts\python.exe`, `.\backend\.venv\Scripts\uvicorn.exe`) without activating.

2. **`docker` not found or PostgreSQL connection refused on `localhost:5432`**
   - Open **Docker Desktop**, wait for Engine ready, and run `docker compose up -d postgres`.
   - Check if a local Windows PostgreSQL service is already bound to `5432`:
     `Get-NetTCPConnection -LocalPort 5432 -ErrorAction SilentlyContinue`
   - **Temporary SQLite dev fallback (no Docker required):** set in `backend\.env`:
     `SCHCMS_DATABASE_URL=sqlite+aiosqlite:///./schcms_local.db`
     then re-run `alembic upgrade head` and `python -m scripts.seed_dev`.

3. **Login succeeds or sets cookies, then immediately logs out / 401 on refresh**
   Keep hostnames consistent between frontend (`http://localhost:3000`) and `NEXT_PUBLIC_API_URL` (`http://localhost:8000/api`) / `SCHCMS_CORS_ORIGINS`. Mixing `localhost` and `127.0.0.1` breaks same-site refresh & `csrf_token` cookies.

4. **`Invalid AES key` / `ValueError` on startup**
   Ensure `SCHCMS_FIELD_ENCRYPTION_KEY` in `backend\.env` is an exact 32-byte Base64 string generated by `backend\scripts\generate_secrets.py`.

5. **Port `8000` or `3000` already in use**
   Find and stop the process using the port:
   ```powershell
   Get-NetTCPConnection -LocalPort 8000 -State Listen | Select-Object OwningProcess
   ```
