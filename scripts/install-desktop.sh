#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${HOME}/.local/share/applications"
DESKTOP_DIR="${HOME}/Desktop"
ICON_PATH="${REPO_DIR}/public/signaflow-logo.png"
MENU_SCRIPT="${REPO_DIR}/scripts/menu.sh"
LAUNCH_SCRIPT="${REPO_DIR}/scripts/launch-desktop.sh"

chmod +x "${REPO_DIR}/start.sh" "${REPO_DIR}/stop.sh" "${REPO_DIR}/scripts/"*.sh

mkdir -p "$APP_DIR"

cat > "${APP_DIR}/signaflow.desktop" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=SignaFlow
GenericName=Digital Signage Control
Comment=Cek status, nyalakan, buka CMS/Kiosk, update, atau matikan server SignaFlow
Exec=${LAUNCH_SCRIPT}
Icon=${ICON_PATH}
Terminal=false
StartupWMClass=signaflow
Categories=Utility;Network;
Actions=OpenKiosk;StopServer;

[Desktop Action OpenKiosk]
Name=Buka Layar TV Kiosk (/kiosk)
Exec=${MENU_SCRIPT} --open-kiosk

[Desktop Action StopServer]
Name=Matikan Server (Stop)
Exec=${MENU_SCRIPT} --stop
EOF

chmod +x "${APP_DIR}/signaflow.desktop"

if [[ -d "$DESKTOP_DIR" ]]; then
  DESKTOP_FILE="${DESKTOP_DIR}/SignaFlow.desktop"
  cp "${APP_DIR}/signaflow.desktop" "$DESKTOP_FILE"
  chmod +x "$DESKTOP_FILE"
  if command -v gio >/dev/null 2>&1; then
    gio set "$DESKTOP_FILE" metadata::trusted true >/dev/null 2>&1 || true
  fi
  echo ">> Shortcut Desktop dipasang di ${DESKTOP_FILE}"
fi

echo ">> Shortcut App Launcher dipasang di ${APP_DIR}/signaflow.desktop"
echo ">> Klik ganda ikon SignaFlow di Desktop untuk start otomatis, kontrol menu, atau klik kanan untuk Kiosk / Stop."
