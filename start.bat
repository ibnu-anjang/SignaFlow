@echo off
setlocal EnableExtensions

cd /d "%~dp0"
title SignaFlow - Launcher

if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo ^>^> File .env otomatis dibuat dari .env.example.
  )
)

set "APP_URL=https://localhost"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%~A"=="NEXT_PUBLIC_APP_URL" set "APP_URL=%%~B"
  )
)
set "APP_URL=%APP_URL:"=%"
set "APP_URL=%APP_URL: =%"
set "KIOSK_URL=%APP_URL%/kiosk"

set "BUILD_FLAG="
set "OPEN_BROWSER=1"
set "NO_PAUSE=0"

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--build" set "BUILD_FLAG=--build"
if /i "%~1"=="-b" set "BUILD_FLAG=--build"
if /i "%~1"=="--no-open" set "OPEN_BROWSER=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"
shift
goto :parse_args

:args_done
where docker >nul 2>&1
if errorlevel 1 (
  echo [Error] Docker tidak ditemukan. Pastikan Docker Desktop sudah terpasang.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo [Error] Docker Desktop belum aktif. Silakan buka Docker Desktop terlebih dahulu.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

set "ALREADY_RUNNING=0"
for /f "usebackq delims=" %%S in (`docker inspect -f "{{.State.Running}}" signaflow-app 2^>nul`) do (
  if /i "%%S"=="true" set "ALREADY_RUNNING=1"
)
if "%ALREADY_RUNNING%"=="1" (
  if not defined BUILD_FLAG set "OPEN_BROWSER=0"
)

echo ^>^> Menyalakan SignaFlow ^(DB + Auto Migrate + App + HTTPS Proxy^)...
if defined BUILD_FLAG (
  docker compose up -d --build
) else (
  docker compose up -d
)
if errorlevel 1 (
  echo [Error] Gagal menjalankan container Docker.
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

echo ^>^> Menunggu layanan siap ^(/api/v1/health^)...
set "READY=0"
for /L %%I in (1,1,45) do (
  powershell -NoProfile -Command "[System.Net.ServicePointManager]::ServerCertificateValidationCallback = {$true}; try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'https://127.0.0.1/api/v1/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }" >nul 2>&1
  if not errorlevel 1 (
    set "READY=1"
    goto :ready_done
  )
  timeout /t 1 /nobreak >nul
)

:ready_done
if "%READY%"=="0" (
  echo [Peringatan] Healthcheck belum merespons dalam 45 detik. Cek log: docker compose logs -f
  if "%NO_PAUSE%"=="0" pause
  exit /b 1
)

echo.
echo ===================================================
echo   SignaFlow aktif dan sehat!
echo   Dashboard CMS  : %APP_URL%/dashboard
echo   Layar TV Kiosk : %KIOSK_URL%
echo   Matikan App    : klik ganda stop.bat
echo   Menu Kontrol   : klik ganda SignaFlow.bat
echo ===================================================
echo.

if "%OPEN_BROWSER%"=="1" start "" "%APP_URL%/dashboard"
if "%NO_PAUSE%"=="0" pause
exit /b 0
