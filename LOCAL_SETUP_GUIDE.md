# PulseCamp Health (SCHCMS) — Full VS Code Local Setup & Run Guide (Windows)

Complete step-by-step guide to inspect, configure, migrate, seed, run, and verify the **Smart Community Health Camp Management System (PulseCamp Health)** on **Windows** inside **Visual Studio Code**.

Every dependency, environment variable, command, port, and URL in this guide is verified directly against the repository source code.

---

## Step 1 — Project Architecture & Codebase Inventory

```text
new community project/
├── backend/                     # FastAPI REST API + Async SQLAlchemy + Alembic
│   ├── alembic/                 # Migrations 0001_auth_rbac_schema .. 0017_reconcile_timestamp_server_defaults
│   ├── app/
│   │   ├── api/routes/          # Route modules mounted under /api (router.py)
│   │   ├── auth/                # JWT + Refresh cookie + Double-submit CSRF dependencies
│   │   ├── core/                # config.py (SCHCMS_* Settings), security.py, rate_limit.py
│   │   ├── db/                  # Async engine/session + optional seed_admin_demo.py
│   │   ├── models/              # ORM models (Users, Camps, Clinical, Rx, AI, Analytics, Notifications)
│   │   ├── schemas/             # Pydantic v2 DTOs
│   │   ├── services/            # Business logic, encryption, email, SSE, reports
│   │   └── main.py              # FastAPI entrypoint, CORS, /healthz, /api/docs
│   ├── scripts/
│   │   ├── generate_secrets.py  # Generates SCHCMS_JWT_SECRET_KEY & SCHCMS_FIELD_ENCRYPTION_KEY
│   │   ├── provision_admin.py   # CLI tool to create an initial ADMIN user
│   │   └── seed_dev.py          # Seeds 1 user per role (5 total) + 1 sample camp (dev/test only)
│   ├── .env.example             # Backend environment template
│   └── pyproject.toml           # Python >=3.11 dependencies & pytest/ruff config
├── frontend/                    # Next.js 15 App Router UI + TypeScript + Tailwind + 3D/WebGL
│   ├── src/app/                 # App Router pages (/, /camps, /auth/*, /dashboard/{role}/*)
│   ├── src/components/          # UI primitives, 3D scenes, Command Center, workspaces
│   ├── src/constants/           # Theme & APP_META.apiBaseUrl fallback
│   ├── src/services/            # api-client.ts & role API wrappers
│   ├── .env.example             # Frontend environment template
│   ├── next.config.ts           # CSP/security headers + Permissions-Policy: camera=(self)
│   └── package.json             # Node scripts & dependencies
├── docker-compose.yml           # Local containers: postgres:16-alpine, minio, mailpit
├── .vscode/settings.json        # Workspace Python terminal .env loading ("python.terminal.useEnvFile": true)
├── .gitignore                   # Ignores .env, backend/.env, frontend/.env.local, *.db, private_storage/
├── RUN_LOCAL.md                 # Quick PowerShell reference (OPS-1)
└── LOCAL_SETUP_GUIDE.md         # This complete VS Code setup guide
```

### Discovered Stack Summary

| Layer | Technologies Found in Source |
| :--- | :--- |
| **Frontend** | **Next.js `^15.3.0`** (`next dev --turbopack` on port `3000`), **React `^19.1.0`**, **TypeScript `^5.8.2`**, **Tailwind CSS `^3.4.17`**, **Three.js `^0.187.0`** (`@react-three/fiber`, `@react-three/drei`), **Recharts**, **Framer Motion**, **Lucide Icons**, **QRCode / jsQR** (webcam QR scanning allowed via `Permissions-Policy: camera=(self)` in [frontend/next.config.ts](frontend/next.config.ts)), **Vitest**, **ESLint**, **Prettier** |
| **Backend** | **FastAPI `>=0.115.0`**, **Uvicorn `>=0.32.0`** (port `8000`), **Pydantic v2 + `pydantic-settings`**, **SQLAlchemy `>=2.0.35`** (asyncio), **Alembic `>=1.14.0`** (17 revisions `0001`–`0017`), **`asyncpg`** (PostgreSQL), **`aiosqlite`** (SQLite dev fallback & test suite), **`pyjwt`** (HS256), **`argon2-cffi`**, **`cryptography`** (AES-256-GCM field/document encryption), **`pytest`**, **`ruff`** |
| **Database** | **PostgreSQL 16** (primary production/Docker target in [docker-compose.yml](docker-compose.yml) & [backend/.env.example](backend/.env.example)) and **SQLite (`aiosqlite`)** fallback supported natively in [backend/app/core/config.py](backend/app/core/config.py) |
| **Authentication & RBAC** | Short-lived in-memory JWT Bearer `access_token` (`15` min default) + `HttpOnly` rotating `schcms_refresh` cookie (`Path=/api/auth`) + double-submit `schcms_csrf` cookie (`X-CSRF-Token` header) + DB `token_version` revocation. Five roles: `ADMIN`, `DOCTOR`, `ORGANIZER`, `VOLUNTEER`, `PATIENT`. Public signup allows Patient, Doctor, Organizer, Volunteer (Doctors & Organizers require Admin approval before portal unlock); Admins are CLI-provisioned only. |
| **API Connection** | Backend mounts all routes under `SCHCMS_API_PREFIX=/api` ([backend/app/main.py](backend/app/main.py), [backend/app/api/routes/router.py](backend/app/api/routes/router.py)). Frontend calls `NEXT_PUBLIC_API_URL` (`http://localhost:8000/api`) with `credentials: "include"` via [frontend/src/services/api-client.ts](frontend/src/services/api-client.ts). Note: Swagger UI is served at **`http://localhost:8000/api/docs`** (not `/docs`). Public `/` and `/camps` probe `/api/health` and render labeled demonstration camp previews (`DEMO_CAMP_PREVIEWS` in `public.service.ts`). |
| **Optional Side Services** | [docker-compose.yml](docker-compose.yml) defines **PostgreSQL 16** (`5432`), **MinIO** (`9000` / `9001` — note encrypted clinical documents currently write to local `backend/private_storage/clinical_documents`), and **Mailpit** (`1025` SMTP / `8025` web inbox). Without Mailpit, `EmailService` degrades gracefully in memory during development. |

---

## Step 2 — Windows Installation Requirements

Install the following tools on Windows before configuring the project:

| Tool | Required Version | Official Download Link | Verify Command (PowerShell) |
| :--- | :--- | :--- | :--- |
| **Node.js (includes npm)** | **20.x LTS or newer** | https://nodejs.org/en/download | `node --version; npm --version` |
| **Python** | **3.11+ (3.12 recommended)** | https://www.python.org/downloads/windows/ *(check "Add python.exe to PATH")* | `python --version` |
| **Git for Windows** | Latest | https://git-scm.com/download/win | `git --version` |
| **Docker Desktop** *(Recommended for PostgreSQL 16 + Mailpit)* | Latest (WSL 2 enabled) | https://www.docker.com/products/docker-desktop/ | `docker --version; docker compose version` |
| **PostgreSQL 16 (Native)** *(Alternative if not using Docker)* | 16.x | https://www.postgresql.org/download/windows/ | `psql --version` |
| **Visual Studio Code** | Latest | https://code.visualstudio.com/download | `code --version` |

> **Current Workspace Machine Status (Checked Automatically):**
> - Installed right now: `Node.js v24.21.0`, `npm 11.19.0`, `Python 3.13.14` (inside `backend\.venv`), `Git 2.55.0`.
> - **Not installed right now:** `docker` / Docker Desktop and native PostgreSQL. If you do not install Docker Desktop or PostgreSQL 16 immediately, use the **SQLite fallback** in Step 3 / Step 4 to run the entire stack right away.

### Recommended VS Code Extensions

Install these in VS Code (`Ctrl+Shift+X`):

1. **Python** (`ms-python.python`) — https://marketplace.visualstudio.com/items?itemName=ms-python.python
2. **Ruff** (`charliermarsh.ruff`) — https://marketplace.visualstudio.com/items?itemName=charliermarsh.ruff
3. **ESLint** (`dbaeumer.vscode-eslint`) — https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint
4. **Prettier - Code formatter** (`esbenp.prettier-vscode`) — https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode
5. **Tailwind CSS IntelliSense** (`bradlc.vscode-tailwindcss`) — https://marketplace.visualstudio.com/items?itemName=bradlc.vscode-tailwindcss
6. **Container Tools / Docker** (`ms-azuretools.vscode-docker`) — https://marketplace.visualstudio.com/items?itemName=ms-azuretools.vscode-docker

---

## Step 3 — First-Time Dependency Setup & Environment Configuration

Open the project folder (`new community project`) in VS Code, then open a VS Code **PowerShell** terminal (`Ctrl+\``).

### 3.1 Install Python Virtual Environment & Frontend Packages

*(Skip `python -m venv` / `npm install` if `backend\.venv` and `frontend\node_modules` already exist, or re-run to ensure packages match.)*

```powershell
# 1. Create and activate Python virtual environment + install backend dependencies
python -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install --upgrade pip
.\backend\.venv\Scripts\pip.exe install -e "backend[dev]"

# 2. Install frontend Node dependencies
npm --prefix frontend install
```

### 3.2 Check Existing `.env` Files Before Copying (Safe Check — Never Overwrite)

```powershell
# Inspect whether env files already exist before touching anything
Test-Path backend\.env
Test-Path frontend\.env.local
```

Create missing environment files safely without overwriting existing ones:

```powershell
if (!(Test-Path backend\.env)) { Copy-Item backend\.env.example backend\.env }
if (!(Test-Path frontend\.env.local)) { Copy-Item frontend\.env.example frontend\.env.local }
```

> **Current Workspace Check:** `frontend\.env.local` already exists (`NEXT_PUBLIC_API_URL=http://localhost:8000/api`, `NEXT_PUBLIC_APP_NAME=PulseCamp Health`), whereas `backend\.env` does not exist yet and must be created with the command above.

### 3.3 Generate Strong Local Secrets (JWT + AES-256-GCM)

Run the built-in generator script:

```powershell
.\backend\.venv\Scripts\python.exe backend\scripts\generate_secrets.py
```

Copy the printed `SCHCMS_JWT_SECRET_KEY=...` and `SCHCMS_FIELD_ENCRYPTION_KEY=...` lines into `backend\.env`.

### 3.4 Complete `backend\.env` & `frontend\.env.local` Configuration

Open **`backend\.env`** in VS Code and configure it cleanly:

```dotenv
SCHCMS_APP_NAME="Smart Community Health Camp Management System"
SCHCMS_APP_ENV=development
SCHCMS_DEBUG=true

# OPTION A (Recommended with Docker / PostgreSQL 16 running on port 5432):
SCHCMS_DATABASE_URL=postgresql+asyncpg://schcms:schcms_dev_password_change_me@localhost:5432/schcms

# OPTION B (Zero-Docker SQLite fallback if Docker/PostgreSQL is not installed yet):
# SCHCMS_DATABASE_URL=sqlite+aiosqlite:///./schcms_local.db

SCHCMS_DB_POOL_SIZE=10
SCHCMS_DB_MAX_OVERFLOW=20
SCHCMS_DB_ECHO=false

# Paste values from backend/scripts/generate_secrets.py here:
SCHCMS_JWT_SECRET_KEY=<PASTE_GENERATED_JWT_SECRET>
SCHCMS_FIELD_ENCRYPTION_KEY=<PASTE_GENERATED_32_BYTE_BASE64_KEY>

SCHCMS_ACCESS_TOKEN_EXPIRE_MINUTES=15
SCHCMS_REFRESH_TOKEN_EXPIRE_DAYS=7
SCHCMS_REMEMBER_ME_REFRESH_DAYS=30
SCHCMS_COOKIE_SECURE=false

# Keep origin matching the exact browser URL
SCHCMS_FRONTEND_URL=http://localhost:3000
SCHCMS_CORS_ORIGINS=["http://localhost:3000","http://127.0.0.1:3000"]

SCHCMS_CLINICAL_STORAGE_DIR=private_storage/clinical_documents
SCHCMS_ANALYTICS_REPORTS_DIR=private_storage/analytics_reports

SCHCMS_SMTP_HOST=localhost
SCHCMS_SMTP_PORT=1025
SCHCMS_SMTP_FROM_EMAIL=noreply@schcms.local
SCHCMS_SMTP_USE_TLS=false
SCHCMS_SMTP_ENABLED=false
SCHCMS_ENABLE_REMINDER_WORKER=false
SCHCMS_ENABLE_SCHEDULED_REPORTS_WORKER=false

# AI Healthcare Assistant: use "mock" offline, or set "gemini" / "openai" + API key
SCHCMS_AI_PROVIDER=mock
SCHCMS_AI_API_KEY=
SCHCMS_AI_MODEL=gemini-2.5-flash
```

Verify **`frontend\.env.local`**:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:8000/api
NEXT_PUBLIC_APP_NAME=PulseCamp Health
```

**Secret Hygiene Rules:**
- `.gitignore` already excludes `backend/.env`, `frontend/.env.local`, `.env`, `*.db`, and `backend/private_storage/`.
- Never commit `backend/.env` or `frontend/.env.local`.
- Never keep `SCHCMS_COOKIE_SECURE=false` or default secrets when `SCHCMS_APP_ENV` is `staging` or `production` — `config.py` blocks startup automatically if insecure secrets remain.

---

## Step 4 — Database Setup, Migrations & Seeding

### 4.1 Create / Start the Database

Choose **one** of these three options matching your `SCHCMS_DATABASE_URL` in `backend\.env`:

#### Option A: PostgreSQL 16 via Docker Compose *(Recommended)*
Start Docker Desktop first, wait until its engine says Running, then in a VS Code terminal at the project root:

```powershell
docker compose up -d postgres mailpit
docker compose ps
```

Wait until `schcms-postgres` reports `(healthy)`. It automatically creates user `schcms`, password `schcms_dev_password_change_me`, and database `schcms` on port `5432`.

#### Option B: Native Windows PostgreSQL 16 (No Docker)
Open `psql` as the `postgres` superuser (`psql -U postgres`) and create the role & database:

```sql
CREATE USER schcms WITH PASSWORD 'schcms_dev_password_change_me';
CREATE DATABASE schcms OWNER schcms;
```

#### Option C: Immediate Local SQLite Fallback (No Docker / No PostgreSQL Needed)
Ensure `backend\.env` has:

```dotenv
SCHCMS_DATABASE_URL=sqlite+aiosqlite:///./schcms_local.db
```

Alembic will create `backend\schcms_local.db` automatically on upgrade.

---

### 4.2 Apply Alembic Migrations (`0001` through `0017`)

Run Alembic from inside the `backend` folder so `alembic.ini` and `backend\.env` load accurately:

```powershell
Push-Location backend
.\.venv\Scripts\alembic.exe upgrade head
Pop-Location
```

Verify current revision matches head (`0017_reconcile_timestamp_server_defaults`):

```powershell
Push-Location backend
.\.venv\Scripts\alembic.exe current
Pop-Location
```

---

### 4.3 Seed Local Accounts (All 5 Roles) or Provision a Custom Admin

#### Recommended for Full Multi-Role Local Testing (`seed_dev.py`)
Creates active accounts for **all 5 roles** (including an approved Doctor & Organizer) plus **1 fictional sample camp** (`[DEV] Community Preventive Screening Camp`), sample assignments, a volunteer task, a patient registration (`DEV-REG-001`), and a sample appointment. Refuses to run in `staging` or `production`.

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m scripts.seed_dev
Pop-Location
```

Save the **one-time randomly generated passwords** printed to the terminal for these accounts:
- **Admin:** `dev.admin@pulsecamp.dev`
- **Verified Doctor:** `dev.doctor@pulsecamp.dev` (`APPROVED`, license `DEV-MED-1001`)
- **Approved Organizer:** `dev.organizer@pulsecamp.dev` (`APPROVED`)
- **Volunteer:** `dev.volunteer@pulsecamp.dev` (assigned QR Check-In Desk Lead + sample task)
- **Patient:** `dev.patient@pulsecamp.dev` (`DEV-PAT-001`, sample registration + appointment)

To rotate all 5 seeded passwords later:

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m scripts.seed_dev --reset-passwords
Pop-Location
```

#### Provisioning Your Own Custom Admin Account (`provision_admin.py`)
Because public registration intentionally blocks `ADMIN` creation:

```powershell
Push-Location backend
.\.venv\Scripts\python.exe -m scripts.provision_admin --email "admin@local.dev" --full-name "Local Admin" --password "YourStrong#Password2026"
Pop-Location
```

---

## Step 5 — Run the Complete Project in VS Code

You need **two active VS Code terminals** running side by side (plus Docker Desktop running beforehand if using PostgreSQL).

### Service Startup Order
1. **Database first** (if using PostgreSQL: ensure `schcms-postgres` / native PostgreSQL is running).
2. **Backend second** (`http://127.0.0.1:8000`).
3. **Frontend third** (`http://localhost:3000`).

### Terminal 1 — FastAPI Backend (`backend/`)

In VS Code, open Terminal 1 (`Ctrl+\``) from project root:

```powershell
Set-Location backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

Expected output includes: `Uvicorn running on http://127.0.0.1:8000` and `Application startup complete.`

### Terminal 2 — Next.js Frontend (`frontend/`)

Click the **Split Terminal** icon (or `+` for a new PowerShell tab) in VS Code, from project root:

```powershell
npm --prefix frontend run dev
```

Expected output includes: `Ready in ...` and `Local: http://localhost:3000`.

### Terminal 3 (Optional Quick Health Verification)

Open a third PowerShell terminal and confirm backend + DB connectivity:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/api/health
Invoke-RestMethod http://127.0.0.1:8000/api/health/database
```

`connected` should be `True`!

---

## Step 6 — Verified Localhost URLs

> **Important Cookie Tip:** Always open the UI at **`http://localhost:3000`** (not `http://127.0.0.1:3000`) so browser origins align cleanly with `NEXT_PUBLIC_API_URL=http://localhost:8000/api` and refresh/CSRF cookies.

### Frontend Public & Auth Routes (`http://localhost:3000`)
- **Public Landing Page:** `http://localhost:3000/`
- **Public Camps Directory:** `http://localhost:3000/camps`
- **Public Camp Detail (Demo Preview IDs):** `http://localhost:3000/camps/<id>`
- **Sign In (All Roles):** `http://localhost:3000/auth/login`
- **Sign Up (Patient / Doctor / Organizer / Volunteer):** `http://localhost:3000/auth/register`
- **Email Verification:** `http://localhost:3000/auth/verify-email`
- **Forgot Password / Reset Password:** `http://localhost:3000/auth/forgot-password` / `http://localhost:3000/auth/reset-password`
- **Account Verification / Approval Status:** `http://localhost:3000/auth/account-status`
- **3D Showcase / Design System:** `http://localhost:3000/3d-showcase`, `http://localhost:3000/design-system`
- **Privacy & Terms:** `http://localhost:3000/legal/privacy`, `http://localhost:3000/legal/terms`

### Role Dashboards (Protected — Sign In First via `/auth/login`)
- **Dashboard Router Redirect:** `http://localhost:3000/dashboard`
- **Admin Dashboard & Subpages:** `http://localhost:3000/dashboard/admin`
  - `/camps`, `/doctors`, `/organizers`, `/patients`, `/volunteers`, `/appointments`, `/checkin`, `/operations`, `/medical-operations`, `/analytics`, `/ai-assistant`, `/notifications`, `/activity-logs`, `/settings`
- **Doctor Dashboard & Subpages:** `http://localhost:3000/dashboard/doctor`
  - `/appointments`, `/availability`, `/consultations`, `/prescriptions`, `/records`, `/patients`, `/camps`, `/analytics`, `/ai-assistant`, `/notifications`, `/profile`, `/settings`
- **Patient Dashboard & Subpages:** `http://localhost:3000/dashboard/patient`
  - `/camps`, `/registrations`, `/passes`, `/appointments`, `/prescriptions`, `/records`, `/history`, `/analytics`, `/ai-assistant`, `/notifications`, `/profile`, `/settings`
- **Organizer Dashboard & Subpages:** `http://localhost:3000/dashboard/organizer`
  - `/camps`, `/camps/new`, `/locations`, `/doctors`, `/volunteers`, `/registrations`, `/schedule`, `/checkin`, `/attendance`, `/operations`, `/analytics`, `/ai-assistant`, `/notifications`, `/profile`, `/settings`
- **Volunteer Dashboard & Subpages:** `http://localhost:3000/dashboard/volunteer`
  - `/assignments`, `/tasks`, `/checkin`, `/attendance`, `/registration-assistance`, `/camp-info`, `/schedule`, `/analytics`, `/ai-assistant`, `/notifications`, `/profile`, `/settings`

### Backend API & Interactive Docs (`http://localhost:8000`)
- **Swagger UI (OpenAPI):** `http://localhost:8000/api/docs`
- **ReDoc Docs:** `http://localhost:8000/api/redoc`
- **OpenAPI JSON Spec:** `http://localhost:8000/api/openapi.json`
- **API Health Check:** `http://localhost:8000/api/health`
- **Database Health Check (`SELECT 1`):** `http://localhost:8000/api/health/database`
- **Container Liveness Probe:** `http://localhost:8000/healthz`
- **Mailpit Web Inbox (optional, if Docker `mailpit` started):** `http://localhost:8025`
- **MinIO Console (optional, if Docker `minio` started):** `http://localhost:9001`

---

## Step 7 — Windows & VS Code Troubleshooting

| Issue | Likely Cause | Exact Fix |
| :--- | :--- | :--- |
| **`Activate.ps1 cannot be loaded because running scripts is disabled`** | Windows PowerShell ExecutionPolicy defaults to `Restricted` | Either run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` OR invoke binaries directly as shown in this guide (`.\backend\.venv\Scripts\python.exe`, `.\backend\.venv\Scripts\uvicorn.exe`). |
| **`Port 8000`, `3000`, or `5432` already in use** (`[Errno 10048]`) | Previous dev server or native PostgreSQL already listening | Inspect owning PID: `Get-NetTCPConnection -LocalPort 8000 -State Listen \| Select-Object OwningProcess`, then stop it with `Stop-Process -Id <PID> -Force` (or start Uvicorn/Next on another port and update `.env` + `frontend\.env.local`). |
| **`docker` not recognized / `localhost:5432` connection refused** | Docker Desktop is not installed or Docker Engine isn't started | Install & launch Docker Desktop (`docker compose up -d postgres`), OR switch `SCHCMS_DATABASE_URL=sqlite+aiosqlite:///./schcms_local.db` in `backend\.env` and re-run `alembic upgrade head` + `seed_dev`. |
| **`alembic.exe upgrade head` fails with `No script_location` or DB URL error** | Running Alembic from project root instead of `backend\` | Always run `Push-Location backend` before running `.\.venv\Scripts\alembic.exe upgrade head`. |
| **`Invalid AES key` / `ValueError` on backend startup** | `SCHCMS_FIELD_ENCRYPTION_KEY` is placeholder or wrong byte length | Re-run `.\backend\.venv\Scripts\python.exe backend\scripts\generate_secrets.py` and paste the 44-character Base64 string into `backend\.env`. |
| **CORS error in browser console** | Origin mismatch (`127.0.0.1:3000` vs `localhost:3000`) or wrong port | Open app strictly at `http://localhost:3000` and ensure `SCHCMS_CORS_ORIGINS=["http://localhost:3000","http://127.0.0.1:3000"]` in `backend\.env`. |
| **Login succeeds then immediately logs out / `401` on refresh** | `SCHCMS_COOKIE_SECURE=true` over HTTP, or mixed hostnames | Set `SCHCMS_COOKIE_SECURE=false` in `backend\.env` for local `http://`, and keep frontend at `http://localhost:3000` matching `NEXT_PUBLIC_API_URL=http://localhost:8000/api`. Restart backend & reload. |
| **Freshly registered Doctor / Organizer cannot access dashboard** | Intended RBAC approval gate (`PENDING_APPROVAL`) | Sign in as `dev.admin@pulsecamp.dev` (`/dashboard/admin/doctors` or `/organizers`) to approve the pending account, or sign in using pre-approved `dev.doctor@pulsecamp.dev` / `dev.organizer@pulsecamp.dev`. |
| **Freshly registered Patient sees `/auth/verify-email` when Mailpit is off** | No local SMTP server running to catch the verification email | Start Mailpit (`docker compose up -d mailpit` -> check `http://localhost:8025`), or use the pre-verified `dev.patient@pulsecamp.dev` account from `seed_dev.py`. |
| **Frontend API calls time out (`Failed to fetch`)** | Backend not started, or `frontend\.env.local` edited without restarting Next.js | Start Uvicorn first on port `8000`, verify `http://localhost:8000/api/health`, and restart `npm --prefix frontend run dev` whenever `frontend\.env.local` changes. |
| **`npm run dev` / `pytest` / `ruff` fails with missing package** | Virtualenv or `node_modules` incomplete | Re-run `.\backend\.venv\Scripts\pip.exe install -e "backend[dev]"` and `npm --prefix frontend install`. |

---

## Step 8 — Project Verification Log (Honest Live Run Summary)

### Verified Live on This Windows Host (`ops/ci-postgres` at commit `1eb52f2`)

- **Alembic Clean DB Schema (`0001`–`0017`):** Verified via `alembic upgrade head` against SQLite (`aiosqlite`) cleanly with zero errors.
- **Dev Account Seeding (`seed_dev.py`):** Seeded all 5 roles (`ADMIN`, verified `DOCTOR`, approved `ORGANIZER`, `VOLUNTEER`, `PATIENT`) plus `[DEV] Community Preventive Screening Camp`.
- **Live FastAPI Backend (`uvicorn` on `127.0.0.1:8000`):** Verified HTTP `200` on `/healthz`, `/api/health`, `/api/health/database` (`connected: true`), `/api/docs`, `/api/openapi.json`, and `CORS` preflight for `Origin: http://localhost:3000`.
- **Live Auth, JWT & RBAC (`http://127.0.0.1:8000/api/*`):** Verified `POST /api/auth/register` (`201`), `POST /api/auth/login` + `GET /api/auth/me` for all 5 roles (`200`), overview APIs (`/api/admin/overview`, `/api/doctor/overview`, `/api/patient/overview`, `/api/organizer/overview`, `/api/volunteer/overview` -> `200`), `403` cross-role denial (`PATIENT` -> `/api/admin/overview`), and `401` unauthenticated denial.
- **Live Next.js Dev Server (`next dev --turbopack` on `localhost:3000`):** Verified HTTP `200` on `/`, `/auth/login`, `/auth/register`, `/camps`, `/dashboard/admin`, `/dashboard/patient`, `/dashboard/doctor`, `/dashboard/organizer`, and `/dashboard/volunteer`.
- **Automated Quality Gates:**
  - `.\backend\.venv\Scripts\ruff.exe check backend` (`All checks passed!`)
  - `.\backend\.venv\Scripts\python.exe -m pytest backend\tests -v` (`41 passed` on Alembic-migrated SQLite)
  - `npm --prefix frontend run format:check`, `lint`, `typecheck`, `test` (`38 passed` across `13` mocked test files), `build` (`88` Next.js routes compiled cleanly)

### NOT Verified Live on This Host (Requires User Action)

- **Docker Compose & Live PostgreSQL 16 Server:** Docker Desktop and PostgreSQL 16 are **not installed** on this Windows machine, so `docker compose up -d postgres` and running the live stack against `postgresql+asyncpg://...` are **unverified locally** (offline PostgreSQL DDL generation `--sql` across `0001`–`0017` succeeded, and `.github/workflows/ci.yml` targets PostgreSQL 16).
- **`backend\.env` File Creation:** Left uncreated so you can choose **PostgreSQL 16** (after installing/starting Docker Desktop or native PostgreSQL) vs **SQLite fallback** (`sqlite+aiosqlite:///./schcms_local.db`) and generate your own local secrets with `backend\scripts\generate_secrets.py`.
