#!/usr/bin/env bash
set -euo pipefail

# Backup PostgreSQL + volume media SignaFlow ke folder ./backups/
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="$ROOT_DIR/backups/$STAMP"
mkdir -p "$BACKUP_DIR"

DB_USER="${POSTGRES_USER:-signaflow}"
DB_NAME="${POSTGRES_DB:-signaflow_db}"

echo "[1/2] Dumping PostgreSQL database ($DB_NAME)..."
docker compose exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" --clean --if-exists > "$BACKUP_DIR/database.sql"

echo "[2/2] Archiving media uploads volume..."
MEDIA_VOL="$(docker volume ls -q --filter "label=com.docker.compose.volume=signaflow_media" | head -n 1)"
MEDIA_VOL="${MEDIA_VOL:-signaflow_signaflow_media}"
docker run --rm -v "$MEDIA_VOL":/data:ro -v "$BACKUP_DIR":/backup alpine \
  tar -czf /backup/media.tar.gz -C /data .

ARCHIVE="$ROOT_DIR/backups/signaflow-backup-$STAMP.tar.gz"
tar -czf "$ARCHIVE" -C "$BACKUP_DIR" database.sql media.tar.gz
rm -rf "$BACKUP_DIR"

echo "Backup selesai: $ARCHIVE"
