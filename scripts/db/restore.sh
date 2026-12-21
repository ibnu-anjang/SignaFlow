#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Pemakaian: bash scripts/db/restore.sh backups/signaflow-backup-YYYYMMDD-HHMMSS.tar.gz"
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARCHIVE="$1"
if [ ! -f "$ARCHIVE" ]; then
  echo "File backup tidak ditemukan: $ARCHIVE"
  exit 1
fi

cd "$ROOT_DIR"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

tar -xzf "$ARCHIVE" -C "$TMP_DIR"

DB_USER="${POSTGRES_USER:-signaflow}"
DB_NAME="${POSTGRES_DB:-signaflow_db}"

echo "[1/3] Memastikan database menyala..."
docker compose up -d db
node scripts/db/wait-for-db.mjs

echo "[2/3] Restore database ($DB_NAME)..."
docker compose exec -T db psql -U "$DB_USER" -d "$DB_NAME" < "$TMP_DIR/database.sql"

echo "[3/3] Restore file media uploads..."
MEDIA_VOL="$(docker volume ls -q --filter "label=com.docker.compose.volume=signaflow_media" | head -n 1)"
MEDIA_VOL="${MEDIA_VOL:-signaflow_signaflow_media}"
docker run --rm -v "$MEDIA_VOL":/data -v "$TMP_DIR":/backup alpine \
  sh -c "rm -rf /data/* && tar -xzf /backup/media.tar.gz -C /data"

echo "Restore selesai! Jalankan: docker compose up -d"
