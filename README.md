# Smart Community Health Camp Management System (SCHCMS)

[![CI](https://github.com/Yashwanth-7676/new-smart-community-health-camp/actions/workflows/ci.yml/badge.svg)](https://github.com/Yashwanth-7676/new-smart-community-health-camp/actions/workflows/ci.yml)

A centralized, multi-role healthcare camp operations platform connecting Administrators, Organizers, Doctors, Volunteers, and Patients.

## Windows PowerShell Development Commands

### 1. Environment Configuration

```powershell
Copy-Item .env.example .env
New-Item -ItemType File -Path frontend\.env.local -Force
```

Set `NEXT_PUBLIC_API_URL=http://localhost:8000/api` and `NEXT_PUBLIC_APP_NAME=PulseCamp Health` inside `frontend\.env.local`.

In local development (`SCHCMS_APP_ENV=development`), new accounts skip email verification; existing unverified local accounts are activated on their next successful login. Production and other non-development environments continue to require email verification. Doctor and Organizer approval is still required. The optional `backend\scripts\seed_admin_demo.py` script adds synthetic sample accounts and records; skip it if you want to use only your own account.

### 2. PostgreSQL Setup

**Option A — Docker Compose (Recommended):**

```powershell
docker compose up -d postgres minio mailpit
```

**Option B — Local PostgreSQL 16 Installation:**

Create database `schcms` and user `schcms` matching `SCHCMS_DATABASE_URL` in `.env`.

### 3. Backend Setup & Run (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"

# Run Alembic migrations
alembic upgrade head

# Start FastAPI dev server
uvicorn app.main:app --reload --port 8000
```

Health endpoints:
- `GET http://localhost:8000/api/health`
- `GET http://localhost:8000/api/health/database`

### 4. Frontend Setup & Run (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

Application URL: `http://localhost:3000`

### 5. Verification Commands

```powershell
# Backend tests & linter
.\backend\.venv\Scripts\python.exe -m pytest backend\tests
.\backend\.venv\Scripts\ruff.exe check backend

# Frontend checks
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run format:check
npm --prefix frontend run build
```
