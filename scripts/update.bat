@echo off
setlocal EnableExtensions

cd /d "%~dp0\.."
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

if exist "%~dp0install-desktop.bat" (
  echo ^>^> Menyinkronkan shortcut Desktop Windows...
  call "%~dp0install-desktop.bat" --silent >nul 2>&1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo [Info] Update Git selesai ^(%BEFORE_REV% -^> %AFTER_REV%^). Docker Desktop belum aktif.
  if "%NO_PAUSE%"=="0" pause
  exit /b 0
)

echo ^>^> Rebuild, sinkron skema DB, dan restart container SignaFlow...
docker compose up -d --build
if errorlevel 1 (
  echo [GAGAL] Rebuild container Docker gagal.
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
if /i not "%BEFORE_REV%"=="%AFTER_REV%" (
  echo   UPDATE BERHASIL! ^(%BEFORE_REV% -^> %AFTER_REV%^)
) else (
  echo   SUDAH VERSI TERBARU ^(%AFTER_REV%^)
)
echo   Healthcheck : %HEALTH_OK%
echo   Dashboard   : https://localhost/dashboard
echo   Layar Kiosk : https://localhost/kiosk
echo ====================================================
echo.
docker compose ps -a
if "%NO_PAUSE%"=="0" pause
exit /b 0
