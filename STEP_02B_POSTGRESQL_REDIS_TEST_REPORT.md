# STEP 02B — PostgreSQL 16 + Redis 7 Test & Diagnosis Report

**Test Date:** `2026-12-01`  
**Branch:** `integration/production-ready` (`e4e73fa`)  
**Isolated Test Environment:**
- PostgreSQL: `pulsecamp-step02-pg16` (`postgres:16-alpine`, `PostgreSQL 16.16`) on `127.0.0.1:55432`, DB `schcms_step02_test`
- Redis: `pulsecamp-step02-redis7` (`redis:7-alpine`, `Redis 7.4.12`) on `127.0.0.1:56379`  
**Safety Compliance:** Zero application, test, workflow, or Compose files were modified. No production/dev DBs or volumes were touched. No secrets were printed.

---

## 1. Phase 1 & 2 — Preflight & Fresh PostgreSQL 16 Migration Results

| Check | Outcome | Observed Result |
| :--- | :--- | :--- |
| Pre-migration DB check | **PASS** | `0` tables in `public` schema of `schcms_step02_test` |
| `alembic upgrade head` | **PASS** | Applied `0001_auth_rbac_schema` -> `0018_pg_constraints_audit_len` -> `0019_sms_delivery` cleanly (`53` tables created in `public`) |
| `alembic heads` & `alembic current` | **PASS** | Single head: `0019_sms_delivery (head)` |

---

## 2. Phase 3 & 4 — Pytest Results on PostgreSQL 16 + Redis 7

**Command:** `pytest tests -v` (`SCHCMS_TEST_DATABASE_URL` = PG16 `schcms_step02_test`, `SCHCMS_TEST_REDIS_URL` = `redis://127.0.0.1:56379/0`, `SCHCMS_APP_ENV=test`)  
**Summary:** **`5 failed, 59 passed, 3 warnings in 322.01s (0:05:22)`** (64 collected, 0 skipped!)

### Redis & Concurrency / Encrypted-Field Highlights (All PASSED)
- `tests/test_hardening_ops2b.py::test_live_redis_rate_limiter_locks_and_pubsub` — **PASS** (real `RedisSlidingWindowRateLimiter`, `RedisLockBackend`, and `RedisNotificationBroker` Pub/Sub on Redis 7.4.12)
- `tests/test_hardening_ops2b.py::test_qr_payload_b64_encryption_and_audit_resource_id_length` — **PASS**
- `tests/test_qr_checkin.py::test_qr_pass_generation_security_revocation_expiration_and_idor` — **PASS**
- `tests/test_qr_checkin.py::test_concurrent_checkin_manual_lookup_queue_and_correction_audit` — **PASS**
- `tests/test_migrations_and_postgres.py::test_concurrent_camp_capacity_row_locking_race` — **PASS** (PG row-lock bypass verified)
- `tests/test_migrations_and_postgres.py::test_concurrent_slot_booking_db_uniqueness_race` — **PASS** (PG `UNIQUE(active_slot_key)` verified)
- `tests/test_sms_provider.py` (6/6 tests) — **PASS** (MSG91 mock, console privacy, template validation)
- `tests/test_sms_worker.py` (7/7 tests, including `test_postgres_workers_do_not_send_the_same_delivery_twice` with `SKIP LOCKED`) — **PASS**

---

## 3. Failed Tests & Exact Error Details

### Failure Group A (3 tests) — Missing `'PRESCRIPTION'` in PostgreSQL `notification_category_enum`
- **Failing Tests:**
  1. `tests/test_advanced_clinical.py::test_consultation_lifecycle_vitals_encryption_versioning_and_docs`
  2. `tests/test_advanced_prescriptions.py::test_advanced_prescription_lifecycle_validation_versioning_and_security`
  3. `tests/test_doctor_workspace.py::test_doctor_clinical_workflows_and_strict_idor_isolation`
- **Exact Error:**
  ```text
  asyncpg.exceptions.InvalidTextRepresentationError: invalid input value for enum notification_category_enum: "PRESCRIPTION"
  sqlalchemy.exc.DBAPIError: (sqlalchemy.dialects.postgresql.asyncpg.Error) invalid input value for enum notification_category_enum: "PRESCRIPTION"
  [SQL: INSERT INTO notifications (user_id, category, priority, title, body, action_url, event_key, is_read, expires_at, archived_at, deleted_at, created_at, id) VALUES ($1::UUID, $2::notification_category_enum, ...)]
  [parameters: (..., 'PRESCRIPTION', 'NORMAL', 'New Prescription Available', ...)]
  ```
- **Classification:** **APPLICATION BUG**
- **Root Cause:** `0002_admin_operations_schema.py` created `notification_category_enum` with `("SYSTEM", "APPROVAL", "CAMP", "APPOINTMENT", "SECURITY")`. `0012_advanced_notifications_comm_schema.py` added `("REGISTRATION", "CONSULTATION", "ASSIGNMENT", "ATTENDANCE", "ANNOUNCEMENT")`. However, `NotificationCategory.PRESCRIPTION` (`backend/app/models/operations.py:215`) was **never added** to PostgreSQL's `notification_category_enum`. SQLite uses unconstrained `VARCHAR` for enums, masking the bug locally.

### Failure Group B (1 test) — PostgreSQL `GROUP BY` Bind-Parameter Mismatch in `analytics_service.py`
- **Failing Test:**
  4. `tests/test_analytics_reporting.py::test_advanced_analytics_permissions_accuracy_exports_and_insights`
- **Exact Error:**
  ```text
  asyncpg.exceptions.GroupingError: column "patient_profiles.city" must appear in the GROUP BY clause or be used in an aggregate function
  [SQL: SELECT coalesce(patient_profiles.city, $1::VARCHAR) AS coalesce_1, count(patient_profiles.id) AS count_1
  FROM patient_profiles GROUP BY coalesce(patient_profiles.city, $2::VARCHAR)]
  [parameters: ('Unspecified', 'Unspecified')]
  ```
- **Classification:** **APPLICATION BUG**
- **Root Cause:** `backend/app/services/analytics_service.py:710-711` constructs `func.coalesce(PatientProfile.city, "Unspecified")` twice (in `select()` and `group_by()`), emitting two distinct bind parameters (`$1`, `$2`). PostgreSQL rejects `GROUP BY coalesce(col, $2)` when `SELECT` uses `coalesce(col, $1)`.

### Failure Group C (1 test) — Alembic vs ORM Drift on `camp_checkin_events.registration_id`
- **Failing Test:**
  5. `tests/test_migrations_and_postgres.py::test_alembic_upgrade_head_empty_db_no_drift`
- **Exact Error:**
  ```text
  AssertionError: Unexpected Alembic vs ORM schema drift detected: [
    ('remove_constraint', UniqueConstraint(Column('registration_id', NullType(), table=<camp_checkin_events>))),
    ('add_index', Index('ix_camp_checkin_events_registration_id', Column('registration_id', Uuid(), table=<camp_checkin_events>, nullable=False), unique=True))
  ]
  ```
- **Classification:** **APPLICATION BUG**
- **Root Cause:** `CampCheckinEvent.registration_id` (`backend/app/models/operations.py:1094-1099`) declares `unique=True, index=True, nullable=False`, which tells Alembic/SQLAlchemy to expect a unique index `ix_camp_checkin_events_registration_id` and no separate `UniqueConstraint`. However, `backend/alembic/versions/0018_pg_constraints_audit_len.py:51-53` assumed `ORM specifies unique=True only` and dropped `ix_camp_checkin_events_registration_id` while leaving the `UniqueConstraint` in place.

---

## 4. Comparison with GitHub Actions Run `46693031756` (Job `142805339944`)

- **Reproducibility:** **100% locally reproduced.**
- Just like CI Job `142805339944`, local `alembic upgrade head` on clean PostgreSQL 16 **PASSED**, while `pytest tests` against PostgreSQL 16 + Redis 7 **FAILED** due to the 3 pre-existing PostgreSQL compatibility bugs above (which SQLite could not detect).
- Note: These 3 bugs also explain why prior CI runs on `deployment/production` (`79ae4f1`) and `feature/sms-notifications` (`a05a9fb`) failed in `Backend (Ruff, Alembic & Pytest on PostgreSQL 16)`.

---

## 5. Recommended Minimal Fixes (Awaiting Approval)

1. **New Migration `backend/alembic/versions/0020_pg_enum_and_index_fixes.py`** (`down_revision = "0019_sms_delivery"`):
   - Execute `ALTER TYPE notification_category_enum ADD VALUE IF NOT EXISTS 'PRESCRIPTION'` on PostgreSQL.
   - Reconcile `camp_checkin_events.registration_id`: drop its unique constraint(s) and ensure unique index `ix_camp_checkin_events_registration_id` exists (matching `CampCheckinEvent` ORM).
   - *(Keep `0018_pg_constraints_audit_len.py` and `0019_sms_delivery_phone_verification.py` immutable.)*
2. **Fix `backend/app/services/analytics_service.py` (lines 707–713)**:
   - Group by `PatientProfile.city` directly (or use `literal_column("'Unspecified'")` / shared labeled expression) so PostgreSQL does not receive separate `$1`/`$2` bind parameters in `SELECT` vs `GROUP BY`.
3. **Re-run Verification**:
   - Re-run `alembic upgrade head`, `pytest tests -v` on `pulsecamp-step02-pg16` + `pulsecamp-step02-redis7`, and `e2e-postgres` equivalents locally before committing & pushing to `integration/production-ready`.

---

**Stopped and awaiting your approval before applying any fixes.**
