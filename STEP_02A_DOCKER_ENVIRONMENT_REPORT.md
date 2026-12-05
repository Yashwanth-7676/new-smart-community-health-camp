# STEP 02A — Isolated Docker Environment Report (PostgreSQL 16 + Redis 7)

**Report Date:** `2026-12-01`  
**Branch:** `integration/production-ready` (`e4e73fa`)  
**Scope:** Docker readiness and isolated PostgreSQL 16 + Redis 7 test container setup. No migrations, application tests, code edits, or deployments were executed.

---

## 1. Docker Readiness

| Check | Result | Observed Output |
| :--- | :--- | :--- |
| `docker version` | **PASS** | Client `29.9.3` (`API 1.56`), Server `Docker Desktop 4.100.1 (247138)`, Engine `29.9.3` (`linux/amd64`) |
| `docker info` | **PASS** | `ServerVersion=29.9.3 OSType=linux OperatingSystem=Docker Desktop` |
| `docker compose version` | **PASS** | `Docker Compose version v5.7.1` |

---

## 2. Existing Environment & Port Inspection

- **Pre-existing Running Containers (Untouched)**:
  - `schcms-postgres` (`postgres:16-alpine`) — `healthy`, mapped `0.0.0.0:5432->5432/tcp`, volume `newcommunityproject_postgres_data`
  - `schcms-mailpit` (`axllent/mailpit:latest`) — `healthy`, mapped `0.0.0.0:1025->1025/tcp`, `0.0.0.0:8025->8025/tcp`
- **Port Conflict Avoidance**:
  - Port `5432` was occupied by `schcms-postgres`.
  - Ports `55432` and `56379` were verified free via `Get-NetTCPConnection` and bound exclusively to `127.0.0.1` for the isolated STEP 02 containers.
- **Configuration Note**: `docker-compose.yml` was not modified. `.env` / secret values were neither printed nor altered.

---

## 3. Isolated STEP 02 Test Containers & Volumes

| Container Name | Image & Version | Host Port | Volume Name | Database / User (No Secrets) | Health Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `pulsecamp-step02-pg16` | `postgres:16-alpine` (`PostgreSQL 16.16`) | `127.0.0.1:55432->5432/tcp` | `pulsecamp_step02_pg16_data` | DB: `schcms_step02_test`, User: `schcms_step02` | **healthy** |
| `pulsecamp-step02-redis7` | `redis:7-alpine` (`Redis 7.4.12`) | `127.0.0.1:56379->6379/tcp` | `pulsecamp_step02_redis7_data` | — | **healthy** |

---

## 4. Service Health-Check Results

- **PostgreSQL 16 (`pulsecamp-step02-pg16`)**:
  - `pg_isready -U schcms_step02 -d schcms_step02_test` -> `/run/postgresql:5432 - accepting connections` (**PASS**)
  - `psql -U schcms_step02 -d schcms_step02_test -t -A -c "SELECT version();"` -> `PostgreSQL 16.16 on x86_64-pc-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit` (**PASS**)
- **Redis 7 (`pulsecamp-step02-redis7`)**:
  - `redis-cli ping` -> `PONG` (**PASS**)
  - `redis-cli info server` -> `redis_version:7.4.12` (**PASS**)

---

## 5. Exact Commands Executed (Credentials Redacted)

```powershell
# 1. Verify Docker
docker version
docker info --format "ServerVersion={{.ServerVersion}} OSType={{.OSType}} OperatingSystem={{.OperatingSystem}}"
docker compose version

# 2. Inspect existing containers, volumes, and candidate ports
docker ps -a --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
docker volume ls --format "table {{.Name}}\t{{.Driver}}"
Get-NetTCPConnection -LocalPort 5432,6379,55432,56379 -ErrorAction SilentlyContinue

# 3. Create isolated volumes & start STEP 02 containers (ephemeral in-memory password omitted)
docker volume create pulsecamp_step02_pg16_data
docker volume create pulsecamp_step02_redis7_data
docker run -d --name pulsecamp-step02-pg16 -e POSTGRES_USER=schcms_step02 -e "POSTGRES_PASSWORD=<REDACTED>" -e POSTGRES_DB=schcms_step02_test -p 127.0.0.1:55432:5432 -v pulsecamp_step02_pg16_data:/var/lib/postgresql/data --health-cmd="pg_isready -U schcms_step02 -d schcms_step02_test" --health-interval=5s --health-timeout=5s --health-retries=10 postgres:16-alpine
docker run -d --name pulsecamp-step02-redis7 -p 127.0.0.1:56379:6379 -v pulsecamp_step02_redis7_data:/data --health-cmd="redis-cli ping" --health-interval=5s --health-timeout=5s --health-retries=10 redis:7-alpine

# 4. Verify health & versions
docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
docker volume ls --format "table {{.Name}}\t{{.Driver}}"
docker exec pulsecamp-step02-pg16 pg_isready -U schcms_step02 -d schcms_step02_test
docker exec pulsecamp-step02-pg16 psql -U schcms_step02 -d schcms_step02_test -t -A -c "SELECT version();"
docker exec pulsecamp-step02-redis7 redis-cli ping
docker exec pulsecamp-step02-redis7 redis-cli info server | Select-String "redis_version"
```

---

**Stopped and awaiting your approval to run STEP 02B (PostgreSQL 16 Alembic migrations, Pytest, Redis 7, SMS worker, and E2E verification against these isolated containers).**
