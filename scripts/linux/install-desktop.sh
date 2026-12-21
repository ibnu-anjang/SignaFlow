#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
APP_DIR="${HOME}/.local/share/applications"
ICON_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"
DESKTOP_DIR="${HOME}/Desktop"
ICON_PATH="${REPO_DIR}/public/signaflow-app-icon.png"
MENU_SCRIPT="${REPO_DIR}/scripts/linux/menu.sh"
LAUNCH_SCRIPT="${REPO_DIR}/scripts/linux/launch-desktop.sh"

chmod +x "${REPO_DIR}/SignaFlow.sh" "${REPO_DIR}/scripts/linux/"*.sh "${REPO_DIR}/scripts/db/"*.sh

mkdir -p "$APP_DIR" "$ICON_DIR"
cp "$ICON_PATH" "${ICON_DIR}/signaflow.png"
gtk-update-icon-cache -f "${HOME}/.local/share/icons/hicolor" >/dev/null 2>&1 || true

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
Categories=Utility;
Actions=OpenKiosk;StopServer;

[Desktop Action OpenKiosk]
Name=Buka Layar TV Kiosk (/kiosk)
Exec=${MENU_SCRIPT} --open-kiosk

[Desktop Action StopServer]
Name=Matikan Server (Stop)
Exec=${MENU_SCRIPT} --stop
EOF

chmod +x "${APP_DIR}/signaflow.desktop"
update-desktop-database "$APP_DIR" >/dev/null 2>&1 || true

if [[ -d "$DESKTOP_DIR" ]]; then
  DESKTOP_FILE="${DESKTOP_DIR}/SignaFlow.desktop"
  # Hapus dulu agar GNOME Desktop Icons (DING) tidak menahan cache ikon lama
  rm -f "$DESKTOP_FILE"
  sleep 0.5
  cp "${APP_DIR}/signaflow.desktop" "$DESKTOP_FILE"
  chmod +x "$DESKTOP_FILE"
  if command -v gio >/dev/null 2>&1; then
    gio set "$DESKTOP_FILE" metadata::trusted true >/dev/null 2>&1 || true
  fi
  echo ">> Shortcut Desktop dipasang di ${DESKTOP_FILE}"
fi

echo ">> Shortcut App Launcher dipasang di ${APP_DIR}/signaflow.desktop"
echo ">> Klik ganda ikon SignaFlow di Desktop untuk start otomatis, kontrol menu, atau klik kanan untuk Kiosk / Stop."
