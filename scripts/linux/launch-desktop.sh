#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
MENU_SCRIPT="${REPO_DIR}/scripts/linux/menu.sh"

# Gunakan --class signaflow agar ikon & window tampil rapi sesuai branding SignaFlow
if command -v kitty >/dev/null 2>&1; then
  exec kitty \
    --class signaflow \
    --title "SignaFlow" \
    -o background=#111622 \
    -o foreground=#f1f5f9 \
    -o cursor=#7267ef \
    -o window_padding_width=18 \
    -o initial_window_width=76c \
    -o initial_window_height=24c \
    "$MENU_SCRIPT"
elif command -v xfce4-terminal >/dev/null 2>&1; then
  exec xfce4-terminal --title="SignaFlow" -e "$MENU_SCRIPT"
elif command -v konsole >/dev/null 2>&1; then
  exec konsole -e "$MENU_SCRIPT"
elif command -v gnome-terminal >/dev/null 2>&1; then
  exec gnome-terminal --title="SignaFlow" -- "$MENU_SCRIPT"
elif command -v kgx >/dev/null 2>&1; then
  exec kgx --title="SignaFlow" -e "$MENU_SCRIPT"
elif command -v x-terminal-emulator >/dev/null 2>&1; then
  exec x-terminal-emulator -e "$MENU_SCRIPT"
else
  exec "$MENU_SCRIPT"
fi
