# AES-256-GCM Field & Document Key Rotation Procedure

Every newly encrypted field and clinical document uses a key-versioned binary envelope:

```text
ENC1:<key_id>:<12-byte random nonce><AES-256-GCM ciphertext + tag>
```

Legacy unversioned blobs (`<12-byte nonce><ciphertext>`) remain readable via the configured keyring.

## Zero-Downtime Rotation Steps

1. **Generate a new 32-byte URL-safe Base64 key:**
   ```powershell
   .\backend\.venv\Scripts\python.exe backend\scripts\generate_secrets.py
   ```
2. **Promote the new key as active while keeping the retiring key in `SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS`:**
   ```dotenv
   SCHCMS_FIELD_ENCRYPTION_KEY_ID=k2
   SCHCMS_FIELD_ENCRYPTION_KEY=<NEW_32_BYTE_KEY>
   SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS={"k1":"<OLD_32_BYTE_KEY>"}
   ```
3. **Restart / reload API workers** so all new writes use `k2` while reads transparently decrypt `k1`, `k2`, and any legacy unversioned records.
4. **Dry-run the batch re-encryption script:**
   ```powershell
   Push-Location backend
   .\.venv\Scripts\python.exe -m scripts.rotate_encryption_keys --dry-run --batch-size 100
   ```
5. **Execute batch re-encryption** (never prints keys, tokens, or PHI):
   ```powershell
   .\.venv\Scripts\python.exe -m scripts.rotate_encryption_keys --batch-size 100
   Pop-Location
   ```
6. **Verify zero remaining legacy/`k1` blobs** with `--dry-run` (`db_rows=0/...`, `storage_docs=0/...`), then remove `k1` from `SCHCMS_FIELD_ENCRYPTION_PREVIOUS_KEYS`.
