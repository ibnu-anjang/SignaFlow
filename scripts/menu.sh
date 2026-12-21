#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_DIR"

APP_URL="https://localhost"
if [[ -f ".env" ]]; then
  env_url="$(grep -E '^NEXT_PUBLIC_APP_URL=' .env | tail -n 1 | cut -d '=' -f 2 | tr -d '[:space:]"'\''' || true)"
  if [[ -n "$env_url" ]]; then
    APP_URL="$env_url"
  fi
fi
ICON_PATH="${REPO_DIR}/public/signaflow-app-icon.png"

notify_user() {
  local title="$1"
  local body="$2"
  if command -v notify-send >/dev/null 2>&1; then
    notify-send -a "SignaFlow" -i "$ICON_PATH" "$title" "$body" >/dev/null 2>&1 || true
  fi
}

is_running() {
  local state
  state="$(docker inspect -f '{{.State.Running}}' signaflow-app 2>/dev/null || echo "false")"
  [[ "$state" == "true" ]]
}

open_url() {
  local url="$1"
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$url" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "$url" >/dev/null 2>&1 || true
  fi
}

# Handle direct Desktop right-click actions
case "${1:-}" in
  --open-kiosk)
    if ! is_running; then
      ./start.sh --no-open
    fi
    open_url "${APP_URL}/kiosk"
    exit 0
    ;;
  --stop)
    if is_running; then
      ./stop.sh
    else
      notify_user "SignaFlow Sudah Mati" "Tidak ada container yang berjalan."
    fi
    exit 0
    ;;
esac

clear 2>/dev/null || true
echo "===================================================="
echo "  SignaFlow — Status & Kontrol Cepat"
echo "===================================================="
echo ""

if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "[Error] Docker daemon belum aktif."
  echo "Jalankan: sudo systemctl start docker"
  notify_user "SignaFlow Gagal Start" "Docker daemon belum aktif."
  echo ""
  read -r -p "Tekan Enter untuk menutup..."
  exit 1
fi

if ! is_running; then
  echo "Status saat ini : MATI (Belum berjalan)"
  echo "Otomatis menyalakan SignaFlow sekarang..."
  echo ""
  ./start.sh
  echo ""
  echo "Pilih langkah selanjutnya:"
  echo "  [M] Masuk ke Menu Kontrol (Kiosk / Stop / Update / Backup)"
  echo "  [Enter] Tutup jendela ini (Server tetap berjalan)"
  echo ""
  read -r -p "Pilihan [M/Enter]: " choice
  if [[ "${choice,,}" != "m" ]]; then
    exit 0
  fi
fi

while true; do
  clear 2>/dev/null || true
  echo "===================================================="
  echo "  SignaFlow — Panel Kontrol & Maintenance"
  echo "===================================================="
  echo ""
  if is_running; then
    HEALTH="$(docker inspect -f '{{.State.Health.Status}}' signaflow-app 2>/dev/null || echo "running")"
    echo "  Status Server   : AKTIF (${HEALTH})"
    echo "  Dashboard CMS   : ${APP_URL}/dashboard"
    echo "  Layar TV Kiosk  : ${APP_URL}/kiosk"
  else
    echo "  Status Server   : MATI"
  fi
  echo ""
  echo "  Pilih aksi:"
  echo "    [1] Buka Dashboard CMS di Browser"
  echo "    [2] Buka Layar TV Kiosk (/kiosk)"
  echo "    [3] Nyalakan Server Docker (Start)"
  echo "    [4] Matikan Server Docker (Stop Aman)"
  echo "    [5] Update dari Git & Rebuild Server"
  echo "    [6] Backup Database + Media (.tar.gz)"
  echo "    [7] Cek Status, Pemakaian RAM & Log Terbaru"
  echo "    [8] Mode Dev Frontend (DB + Next.js Turbopack)"
  echo "    [0] Keluar (tutup jendela ini)"
  echo ""
  read -r -p "  Pilihan [0-8]: " ans
  echo ""

  case "$ans" in
    1)
      if ! is_running; then ./start.sh; else open_url "${APP_URL}/dashboard"; fi
      ;;
    2)
      if ! is_running; then ./start.sh --no-open; fi
      open_url "${APP_URL}/kiosk"
      ;;
    3)
      ./start.sh --no-open
      read -r -p "  Tekan Enter untuk kembali ke menu..."
      ;;
    4)
      ./stop.sh
      read -r -p "  Tekan Enter untuk kembali ke menu..."
      ;;
    5)
      ./scripts/update.sh
      read -r -p "  Tekan Enter untuk kembali ke menu..."
      ;;
    6)
      ./scripts/backup.sh
      read -r -p "  Tekan Enter untuk kembali ke menu..."
      ;;
    7)
      docker compose ps -a
      echo ""
      docker stats --no-stream signaflow-db signaflow-app signaflow-proxy 2>/dev/null || true
      echo ""
      docker compose logs --tail=20 app 2>/dev/null || true
      echo ""
      read -r -p "  Tekan Enter untuk kembali ke menu..."
      ;;
    8)
      npm run start:dev
      ;;
    0|"")
      exit 0
      ;;
    *)
      echo "  Pilihan tidak dikenal."
      sleep 1
      ;;
  esac
done
