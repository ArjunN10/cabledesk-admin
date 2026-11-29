# Backup & Restore Guide

## Overview

CableDesk CRM uses MongoDB's native `mongodump` / `mongorestore` tools for backups, supplemented by archiving to ZIP and optional cloud upload (Google Drive).

## Backup Schedule

| Trigger | Frequency | Retention |
|---|---|---|
| Scheduled | Daily at 02:00 UTC | 30 days |
| Manual | On demand | 7 days |
| Pre-upgrade | Before each deployment | 90 days |

## Backup Contents

Each backup contains:
- Full MongoDB dump (all collections)
- Archive metadata JSON (timestamp, version, trigger, DB name)

## Backup Process

### Automatic (Nightly)

The API's `node-cron` scheduler triggers nightly at the time configured in `BACKUP_CRON` (default: `0 2 * * *`).

```
Trigger → mongodump → ZIP → move to BACKUP_DIR → cleanup old backups → notify
```

### Manual Backup (from API)

```bash
POST /api/v1/backups/trigger
Authorization: (requires backups:create permission)
```

### Manual CLI Backup

```bash
mongodump --uri="mongodb://user:pass@localhost:27017/cabledesk?replicaSet=rs0&authSource=admin" \
  --out="./backups/$(date +%Y%m%d_%H%M%S)"
```

Then compress:
```bash
tar -czf backup_$(date +%Y%m%d).tar.gz ./backups/$(date +%Y%m%d_%H%M%S)
```

## Restore Process

> ⚠️ **CAUTION**: Restore will overwrite existing data. Always backup before restoring.

### Step 1: Stop the API
```bash
systemctl stop cabledesk-api
# or docker compose stop api
```

### Step 2: Restore from dump
```bash
mongorestore \
  --uri="mongodb://user:pass@localhost:27017/cabledesk?replicaSet=rs0&authSource=admin" \
  --drop \
  ./backups/20260101_020000
```

### Step 3: Verify
```bash
mongosh --uri="..." --eval "db.clients.countDocuments({})"
```

### Step 4: Restart API
```bash
systemctl start cabledesk-api
```

### Via API (Phase 6)

```
POST /api/v1/backups/:id/restore
```

## Backup Verification

After each backup, the system automatically:
1. Verifies the dump completed successfully (exit code 0)
2. Checks archive integrity (zip test)
3. Updates `BackupLog` document in DB (status: SUCCESS / FAILED)
4. Sends notification if backup fails (NotificationSeverity.CRITICAL)

## Cloud Backup (Optional)

Set Google Drive credentials in env:
```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
BACKUP_DRIVE_FOLDER_ID=...
```

Backups are uploaded to Google Drive after local archive creation.

## Backup File Structure

```
./backups/
├─ 2026-01-01_020000_scheduled/
│  ├─ cabledesk/
│  │  ├─ clients.bson
│  │  ├─ payments.bson
│  │  ├─ ledgerEntries.bson
│  │  └─ ...
│  └─ metadata.json
└─ 2026-01-01_020000_scheduled.zip
```

## Disaster Recovery RTO/RPO

| Metric | Target |
|---|---|
| Recovery Time Objective (RTO) | < 2 hours |
| Recovery Point Objective (RPO) | < 24 hours (nightly backup) |
| Manual RPO | < 1 minute (on-demand backup before changes) |
