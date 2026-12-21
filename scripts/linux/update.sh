#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
REPO_DIR="$(pwd)"
ICON_PATH="${REPO_DIR}/public/signaflow-app-icon.png"

if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp .env.example .env
fi

notify_update() {
  local urgency="$1"
  local title="$2"
  local body="$3"
  if command -v notify-send >/dev/null 2>&1; then
    notify-send -u "$urgency" -a "SignaFlow" -i "$ICON_PATH" "$title" "$body" >/dev/null 2>&1 || true
  fi
}

on_error() {
  echo ""
  echo "[GAGAL] Update SignaFlow terhenti karena terjadi error."
  notify_update "critical" "Update SignaFlow Gagal" "Periksa terminal untuk melihat detail error."
}
trap on_error ERR

BEFORE_REV="$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")"

echo ">> Mengambil update terbaru dari Git..."
git pull --ff-only

AFTER_REV="$(git rev-parse --short HEAD 2>/dev/null || echo "unknown")"

if [[ "$BEFORE_REV" != "$AFTER_REV" && "$BEFORE_REV" != "unknown" ]]; then
  echo ""
  echo ">> Perubahan baru (${BEFORE_REV} -> ${AFTER_REV}):"
  git log --oneline -n 5 "${BEFORE_REV}..${AFTER_REV}" || true
  echo ""
fi

chmod +x SignaFlow.sh scripts/linux/*.sh scripts/db/*.sh 2>/dev/null || true

if [[ -f "${HOME}/.local/share/applications/signaflow.desktop" || -f "${HOME}/Desktop/SignaFlow.desktop" ]]; then
  echo ">> Menyinkronkan shortcut Desktop..."
  ./scripts/linux/install-desktop.sh >/dev/null
fi

echo ">> Rebuild, sinkron skema DB, dan restart container SignaFlow..."
docker compose up -d --build

echo ">> Menunggu /api/v1/health siap..."
HEALTH_OK=false
for _ in $(seq 1 45); do
  if curl -kfsS "https://127.0.0.1/api/v1/health" >/dev/null 2>&1; then
    HEALTH_OK=true
    break
  fi
  sleep 1
done

echo ">> Membersihkan image Docker lama..."
docker image prune -f >/dev/null 2>&1 || true

echo ""
echo "===================================================="
if [[ "$BEFORE_REV" != "$AFTER_REV" ]]; then
  echo "  UPDATE BERHASIL! (${BEFORE_REV} -> ${AFTER_REV})"
  NOTIFY_TITLE="SignaFlow Berhasil Di-update!"
  NOTIFY_BODY="Versi ${BEFORE_REV} -> ${AFTER_REV} aktif di https://localhost/dashboard"
else
  echo "  SUDAH VERSI TERBARU (${AFTER_REV})"
  NOTIFY_TITLE="SignaFlow Sudah Versi Terbaru (${AFTER_REV})"
  NOTIFY_BODY="Rebuild selesai & aktif di https://localhost/dashboard"
fi
echo "  Healthcheck : $([[ "$HEALTH_OK" == true ]] && echo "OK" || echo "Checking...")"
echo "  Dashboard   : https://localhost/dashboard"
echo "  Layar Kiosk : https://localhost/kiosk"
echo "===================================================="
echo ""
docker compose ps -a

notify_update "normal" "$NOTIFY_TITLE" "$NOTIFY_BODY"
