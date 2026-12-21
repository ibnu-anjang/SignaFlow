#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."

echo ">> Menghentikan container SignaFlow secara aman (volume data tetap terjaga)..."
docker compose down

echo ">> Status container saat ini:"
docker compose ps -a

if command -v notify-send >/dev/null 2>&1; then
  notify-send -a "SignaFlow" -i "$(pwd)/public/signaflow-app-icon.png" "SignaFlow Dimatikan" "Container Docker telah dihentikan aman." >/dev/null 2>&1 || true
fi
