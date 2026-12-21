@echo off
setlocal EnableExtensions

cd /d "%~dp0\..\.."
set "REPO_DIR=%CD%"
set "ICON_PATH=%REPO_DIR%\public\signaflow-logo.ico"
title SignaFlow - Update Server

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

if not exist ".env" (
  if exist ".env.example" copy ".env.example" ".env" >nul
)

set "BEFORE_REV=unknown"
for /f "usebackq delims=" %%R in (`git rev-parse --short HEAD 2^>nul`) do set "BEFORE_REV=%%R"

echo ^>^> Mengambil update terbaru dari Git...
git fetch origin
git pull --ff-only
if errorlevel 1 (
  echo [GAGAL] git pull gagal. Pastikan tidak ada konflik perubahan lokal atau jalankan git status.
  call :notify_win "Error" "Update SignaFlow Gagal" "git pull gagal. Cek log di launcher atau terminal."
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

set "AFTER_REV=unknown"
for /f "usebackq delims=" %%R in (`git rev-parse --short HEAD 2^>nul`) do set "AFTER_REV=%%R"

if /i not "%BEFORE_REV%"=="%AFTER_REV%" (
  echo.
  echo ^>^> Perubahan baru ^(%BEFORE_REV% -^> %AFTER_REV%^):
  git log --oneline -n 5 %BEFORE_REV%..%AFTER_REV% 2>nul
  echo.
)

powershell -NoProfile -Command "$d = [Environment]::GetFolderPath('Desktop'); $s = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'; if ((Test-Path (Join-Path $d 'SignaFlow.lnk')) -or (Test-Path (Join-Path $s 'SignaFlow.lnk')) -or (Test-Path '%REPO_DIR%\SignaFlowLauncher.exe')) { exit 0 } else { exit 1 }" >nul 2>&1
if not errorlevel 1 (
  echo ^>^> Menyinkronkan ulang launcher ^& shortcut Windows...
  call "%~dp0install-desktop.bat" --silent >nul 2>&1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo [Info] Update Git selesai ^(%BEFORE_REV% -^> %AFTER_REV%^). Docker Desktop belum aktif.
  call :notify_win "Info" "Update Git SignaFlow Selesai" "Repo diperbarui ke versi %AFTER_REV% (Docker belum aktif)."
  if "%NO_PAUSE%"=="0" pause
  exit /b 0
)

echo ^>^> Rebuild, sinkron skema DB, dan restart container SignaFlow...
docker compose up -d --build
if errorlevel 1 (
  echo [GAGAL] Rebuild container Docker gagal.
  call :notify_win "Error" "Update SignaFlow Gagal" "Rebuild container Docker gagal."
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

echo ^>^> Menunggu layanan siap ^(healthcheck Docker^)...
set "HEALTH_OK=0"
for /L %%I in (1,1,60) do (
  for /f "usebackq delims=" %%H in (`docker inspect -f "{{.State.Health.Status}}" signaflow-app 2^>nul`) do (
    if /i "%%H"=="healthy" (
      set "HEALTH_OK=1"
      goto :cleanup_done
    )
  )
  timeout /t 1 /nobreak >nul
)

:cleanup_done
docker image prune -f >nul 2>&1
echo.
echo ====================================================
if /i not "%BEFORE_REV%"=="%AFTER_REV%" goto :done_updated
echo   SUDAH VERSI TERBARU ^(%AFTER_REV%^)
call :notify_win "Info" "SignaFlow Sudah Versi Terbaru" "Versi %AFTER_REV% aktif di https://localhost/dashboard"
goto :done_footer

:done_updated
echo   UPDATE BERHASIL! ^(%BEFORE_REV% -^> %AFTER_REV%^)
call :notify_win "Info" "SignaFlow Berhasil Di-update!" "Versi %BEFORE_REV% -^> %AFTER_REV% aktif di https://localhost/dashboard"

:done_footer
echo   Healthcheck : %HEALTH_OK%
echo   Dashboard   : https://localhost/dashboard
echo   Layar Kiosk : https://localhost/kiosk
echo ====================================================
echo.
docker compose ps -a
if "%NO_PAUSE%"=="0" pause
exit /b 0

:notify_win
set "TIP_ICON=%~1"
set "TIP_TITLE=%~2"
set "TIP_MSG=%~3"
start "" /b powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command ^
  "try { Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = if (Test-Path '%ICON_PATH%') { New-Object System.Drawing.Icon('%ICON_PATH%') } else { [System.Drawing.SystemIcons]::Information }; $n.Visible = $true; $icon = [System.Windows.Forms.ToolTipIcon]::%TIP_ICON%; $n.ShowBalloonTip(5000, '%TIP_TITLE%', '%TIP_MSG%', $icon); Start-Sleep -Seconds 5; $n.Dispose() } catch {}" >nul 2>&1
goto :eof
