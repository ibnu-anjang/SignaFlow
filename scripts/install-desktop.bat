@echo off
setlocal EnableExtensions

cd /d "%~dp0\.."
set "REPO_DIR=%CD%"
set "VBS_SCRIPT=%REPO_DIR%\scripts\launch-ui.vbs"
set "ICON_PATH=%REPO_DIR%\public\signaflow-logo.ico"

set "SILENT=0"
if /i "%~1"=="--silent" set "SILENT=1"

title SignaFlow - Pasang Shortcut GUI Windows

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$desktop = [Environment]::GetFolderPath('Desktop');" ^
  "$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs';" ^
  "foreach ($dir in @($desktop, $startMenu)) {" ^
  "  if (Test-Path $dir) {" ^
  "    $lnk = $ws.CreateShortcut((Join-Path $dir 'SignaFlow.lnk'));" ^
  "    $lnk.TargetPath = 'wscript.exe';" ^
  "    $lnk.Arguments = '\"' + '%VBS_SCRIPT%' + '\"';" ^
  "    $lnk.WorkingDirectory = '%REPO_DIR%';" ^
  "    if (Test-Path '%ICON_PATH%') { $lnk.IconLocation = '%ICON_PATH%' };" ^
  "    $lnk.Description = 'SignaFlow Status, Launcher & Kontrol Server';" ^
  "    $lnk.Save();" ^
  "  }" ^
  "}"

if exist "%SystemRoot%\System32\ie4uinit.exe" "%SystemRoot%\System32\ie4uinit.exe" -show >nul 2>&1

if "%SILENT%"=="1" exit /b 0

echo.
echo ===================================================
echo   Shortcut GUI SignaFlow berhasil dipasang di:
echo     - Desktop     : SignaFlow.lnk ^(tanpa jendela CMD^)
echo     - Start Menu  : SignaFlow
echo.
echo   Tinggal klik ganda ikon SignaFlow di Desktop!
echo ===================================================
echo.
pause
