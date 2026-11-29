# SMS notifications

The SMS queue reuses `scheduled_reminder_jobs` and records delivery outcomes in
`notification_deliveries`. SMS is opt-in. The console provider is selected for
local development and tests; production delivery uses the MSG91 Flow adapter.
MSG91 is the selected provider because India DLT registration and sender/template
IDs are first-class deployment requirements. Credentials and IDs are environment
variables only.

## Local worker

With the backend virtual environment active and a migrated database configured,
run the worker from the `backend` directory:

```powershell
$env:SCHCMS_SMS_PROVIDER = "console"
$env:SCHCMS_SMS_WORKER_ENABLED = "true"
.\.venv\Scripts\python.exe -m app.workers.sms_worker
```

The worker uses PostgreSQL as its durable queue and claims deliveries with
`FOR UPDATE SKIP LOCKED`; multiple instances may run concurrently. It polls
persisted due jobs, applies database-backed user/provider rate limits, retries
transient errors with exponential backoff, and dead-letters exhausted attempts.
Do not run the console provider in production. The development console logs only
the template key; it does not print recipients, placeholder values, message
bodies, tokens, or provider credentials.

## India DLT and MSG91 setup

Before enabling MSG91:

1. Register the organization/entity with the applicable Indian telecom
   Distributed Ledger Technology (DLT) portal and complete principal-entity
   verification.
2. Register the sender header/ID and obtain approval.
3. Register each exact message template below, including its variable order.
   Submit the final copy for approval; do not edit the text after template
   approval without registering the revision.
4. Create an MSG91 Flow for each approved template and record the DLT/template
   IDs. Confirm the provider's current API behavior and header requirements with
   MSG91 before production rollout.
5. Configure `SCHCMS_SMS_PROVIDER=msg91`, the auth key, sender ID, and every
   `SCHCMS_SMS_TEMPLATE_*` value from the environment/secret manager. Set a
   stable random `SCHCMS_SMS_PHONE_HASH_KEY` of at least 32 bytes and a
   `SCHCMS_SMS_WEBHOOK_SECRET` if inbound STOP callbacks are configured.
6. Enable the separate worker with `SCHCMS_SMS_WORKER_ENABLED=true`. Verify
   delivery and STOP behavior using an approved test route/number before sending
   to patients.

The backend's fixed template catalog and placeholder order are:

| Key | Exact body submitted for DLT registration | Placeholders in order |
| --- | --- | --- |
| `patient_welcome` | Welcome to Smart Community Health Camp. Your account is ready. | none |
| `phone_verification` | Your Smart Community Health Camp verification code is {code}. It expires in {expiry_minutes} minutes. | `code`, `expiry_minutes` |
| `camp_registration` | Registration confirmed: {camp_name} on {date} at {time}, {venue}. Ref: {reference}. | `camp_name`, `date`, `time`, `venue`, `reference` |
| `camp_reminder` | Reminder: {camp_name} is on {date} at {time}, {venue}. Ref: {reference}. | `camp_name`, `date`, `time`, `venue`, `reference` |
| `camp_rescheduled` | Schedule update: {camp_name} is now on {date} at {time}, {venue}. Ref: {reference}. | `camp_name`, `date`, `time`, `venue`, `reference` |
| `camp_cancelled` | Cancellation update: {camp_name} on {date} at {time} at {venue} is cancelled. Ref: {reference}. | `camp_name`, `date`, `time`, `venue`, `reference` |
| `appointment_reminder` | Reminder: your appointment is on {date} at {time}, {venue}. Ref: {reference}. | `date`, `time`, `venue`, `reference` |
| `appointment_rescheduled` | Schedule update: your appointment is now on {date} at {time}, {venue}. Ref: {reference}. | `date`, `time`, `venue`, `reference` |
| `appointment_cancelled` | Cancellation update: your appointment on {date} at {time} at {venue} is cancelled. Ref: {reference}. | `date`, `time`, `venue`, `reference` |

These are the application's fixed template strings, not evidence of provider
approval. DLT registration, MSG91 production credentials, live delivery, and
provider callback/STOP wiring remain **UNVERIFIED** until completed with the
operator's account.

## Preferences, privacy, and operations

- SMS notifications and SMS reminders default off and can be changed only by the
  authenticated patient. SMS reminders require SMS enabled, a verified phone,
  explicit SMS reminder preference, and the existing privacy consent.
- The patient can request a short-lived one-time phone code in notification
  preferences. Codes are stored as keyed hashes, expire, are single-use, have
  attempt limits, and are not logged. Verification request responses do not
  reveal account or phone eligibility.
- Camp confirmations and updates contain only camp name, date, time, venue, and
  registration reference. Appointment texts contain scheduling information and
  a reference only; messages never include diagnoses, results, medication, or
  other clinical details.
- Phone numbers remain encrypted at rest and are decrypted only while preparing
  an actual send. Delivery history stores a masked number, template key,
  provider/status metadata, response code, attempt count, and a short error
  category; it does not store the full number, message body, or provider response
  body.
- Staff delivery-log access is restricted by existing role/camp ownership.
  Patient self-service SMS opt-out is available in preferences; configured
  providers may additionally post authenticated STOP callbacks.
- WhatsApp is an interface slot only and is not implemented.
