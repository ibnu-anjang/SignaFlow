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
git pull --ff-only
if errorlevel 1 (
  echo [GAGAL] git pull gagal. Pastikan tidak ada konflik perubahan lokal.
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

echo ^>^> Menunggu /api/v1/health siap...
set "HEALTH_OK=0"
for /L %%I in (1,1,45) do (
  powershell -NoProfile -Command "[System.Net.ServicePointManager]::ServerCertificateValidationCallback = {$true}; try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'https://127.0.0.1/api/v1/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
  if not errorlevel 1 (
    set "HEALTH_OK=1"
    goto :cleanup_done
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
echo   Dashboard   : https://localhost/dashboard
echo   Layar Kiosk : https://localhost/kiosk
echo ====================================================
echo.
docker compose ps -a
if "%NO_PAUSE%"=="0" pause
exit /b 0
