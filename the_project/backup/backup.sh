#!/usr/bin/env bash
set -e

TIMESTAMP=$(date +%Y-%m-%d_%H-%M-%S)
BACKUP_FILE="/tmp/backup-${TIMESTAMP}.sql"

echo "Starting database backup..."
pg_dump "$DATABASE_URL" > "$BACKUP_FILE"

echo "Authenticating to Google Cloud..."
gcloud auth activate-service-account --key-file=/var/secrets/google/key.json

echo "Uploading backup to gs://${BUCKET_NAME}..."
gsutil cp "$BACKUP_FILE" "gs://${BUCKET_NAME}/backup-${TIMESTAMP}.sql"

echo "Backup completed successfully!"
