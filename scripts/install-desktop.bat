@echo off
setlocal EnableExtensions

cd /d "%~dp0\.."
set "REPO_DIR=%CD%"
set "TARGET_BAT=%REPO_DIR%\SignaFlow.bat"
set "ICON_PATH=%REPO_DIR%\public\signaflow-logo.ico"
title SignaFlow - Pasang Shortcut Desktop Windows

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$desktop = [Environment]::GetFolderPath('Desktop');" ^
  "$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs';" ^
  "foreach ($dir in @($desktop, $startMenu)) {" ^
  "  if (Test-Path $dir) {" ^
  "    $lnk = $ws.CreateShortcut((Join-Path $dir 'SignaFlow.lnk'));" ^
  "    $lnk.TargetPath = '%TARGET_BAT%';" ^
  "    $lnk.WorkingDirectory = '%REPO_DIR%';" ^
  "    if (Test-Path '%ICON_PATH%') { $lnk.IconLocation = '%ICON_PATH%' };" ^
  "    $lnk.Description = 'SignaFlow Status, Launcher & Kontrol Server';" ^
  "    $lnk.Save();" ^
  "  }" ^
  "}"

if exist "%SystemRoot%\System32\ie4uinit.exe" "%SystemRoot%\System32\ie4uinit.exe" -show >nul 2>&1

echo.
echo ===================================================
echo   Shortcut SignaFlow berhasil dipasang di:
echo     - Desktop     : SignaFlow.lnk
echo     - Start Menu  : SignaFlow
echo.
echo   Tinggal klik ganda ikon SignaFlow di Desktop!
echo ===================================================
echo.
pause
