#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

if [[ ! -f ".env" && -f ".env.example" ]]; then
  cp .env.example .env
  echo ">> File .env otomatis dibuat dari .env.example."
fi

APP_URL="https://localhost"
if [[ -f ".env" ]]; then
  env_url="$(grep -E '^NEXT_PUBLIC_APP_URL=' .env | tail -n 1 | cut -d '=' -f 2 | tr -d '[:space:]"'\''' || true)"
  if [[ -n "$env_url" ]]; then
    APP_URL="$env_url"
  fi
fi
KIOSK_URL="${APP_URL}/kiosk"
ICON_PATH="$(pwd)/public/signaflow-app-icon.png"

BUILD_FLAG=""
OPEN_BROWSER=true

for arg in "$@"; do
  case "$arg" in
    --build|-b)
      BUILD_FLAG="--build"
      ;;
    --no-open)
      OPEN_BROWSER=false
      ;;
    *)
      echo "Opsi tidak dikenal: $arg"
      echo "Penggunaan: ./scripts/linux/start.sh [--build] [--no-open]"
      exit 1
      ;;
  esac
done

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Docker tidak ditemukan. Pastikan Docker sudah terpasang."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Error: Docker daemon belum aktif. Jalankan service Docker terlebih dahulu."
  exit 1
fi

ALREADY_RUNNING=false
if [[ "$(docker inspect -f '{{.State.Running}}' signaflow-app 2>/dev/null || echo "false")" == "true" ]]; then
  ALREADY_RUNNING=true
fi

if [[ "$ALREADY_RUNNING" == true && -z "$BUILD_FLAG" ]]; then
  OPEN_BROWSER=false
fi

echo ">> Menyalakan SignaFlow (DB + Auto Migrate + App + HTTPS Proxy)..."
if [[ -n "$BUILD_FLAG" ]]; then
  docker compose up -d --build
else
  docker compose up -d
fi

echo ">> Menunggu layanan siap (/api/v1/health)..."
READY=false
for _ in $(seq 1 45); do
  if curl -kfsS "https://127.0.0.1/api/v1/health" >/dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 1
done

if [[ "$READY" != true ]]; then
  echo "Peringatan: Healthcheck belum merespons dalam 45 detik. Cek log dengan: docker compose logs -f"
  exit 1
fi

echo ""
echo "SignaFlow aktif dan sehat!"
echo "  Dashboard CMS   : ${APP_URL}/dashboard"
echo "  Layar TV Kiosk  : ${KIOSK_URL}"
echo "  Matikan Server  : ./scripts/linux/stop.sh"
echo "  Menu Kontrol    : ./SignaFlow.sh"
echo ""

if command -v notify-send >/dev/null 2>&1; then
  if [[ "$ALREADY_RUNNING" == true ]]; then
    notify-send -a "SignaFlow" -i "$ICON_PATH" "SignaFlow Sudah Aktif" "Berjalan di ${APP_URL}/dashboard" >/dev/null 2>&1 || true
  else
    notify-send -a "SignaFlow" -i "$ICON_PATH" "SignaFlow Aktif" "CMS siap di ${APP_URL}/dashboard" >/dev/null 2>&1 || true
  fi
fi

if [[ "$OPEN_BROWSER" == true ]]; then
  if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "${APP_URL}/dashboard" >/dev/null 2>&1 || true
  elif command -v open >/dev/null 2>&1; then
    open "${APP_URL}/dashboard" >/dev/null 2>&1 || true
  fi
fi
