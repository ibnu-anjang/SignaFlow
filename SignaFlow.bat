@echo off
setlocal EnableExtensions

cd /d "%~dp0"
title SignaFlow - Panel Kontrol & Maintenance

set "APP_URL=https://localhost"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%~A"=="NEXT_PUBLIC_APP_URL" set "APP_URL=%%~B"
  )
)
set "APP_URL=%APP_URL:"=%"
set "APP_URL=%APP_URL: =%"

docker info >nul 2>&1
if errorlevel 1 (
  echo [Error] Docker Desktop belum berjalan.
  echo Silakan buka Docker Desktop terlebih dahulu lalu klik ganda SignaFlow.bat lagi.
  echo.
  pause
  exit /b 1
)

:menu_loop
cls
set "RUNNING=0"
set "HEALTH=mati"
for /f "usebackq delims=" %%S in (`docker inspect -f "{{.State.Running}}" signaflow-app 2^>nul`) do (
  if /i "%%S"=="true" set "RUNNING=1"
)
if "%RUNNING%"=="1" (
  for /f "usebackq delims=" %%H in (`docker inspect -f "{{.State.Health.Status}}" signaflow-app 2^>nul`) do set "HEALTH=%%H"
)

echo ====================================================
echo   SignaFlow - Panel Kontrol ^& Maintenance
echo ====================================================
echo.
if "%RUNNING%"=="1" (
  echo   Status Server   : AKTIF ^(%HEALTH%^)
  echo   Dashboard CMS   : %APP_URL%/dashboard
  echo   Layar TV Kiosk  : %APP_URL%/kiosk
) else (
  echo   Status Server   : MATI
)
echo.
echo   Pilih aksi:
echo     [1] Buka Dashboard CMS di Browser
echo     [2] Buka Layar TV Kiosk ^(/kiosk^)
echo     [3] Nyalakan Server Docker ^(Start^)
echo     [4] Matikan Server Docker ^(Stop Aman^)
echo     [5] Update dari Git ^& Rebuild Server
echo     [6] Cek Status, Pemakaian RAM ^& Log Terbaru
echo     [7] Mode Dev Frontend ^(DB Docker + Next.js Turbopack^)
echo     [0] Keluar
echo.
set "ans="
set /p "ans=  Pilihan [0-7]: "
echo.

if "%ans%"=="1" (
  if "%RUNNING%"=="0" (
    call "%~dp0start.bat" --no-pause
  ) else (
    start "" "%APP_URL%/dashboard"
  )
  goto :menu_loop
)
if "%ans%"=="2" (
  if "%RUNNING%"=="0" call "%~dp0start.bat" --no-open --no-pause
  start "" "%APP_URL%/kiosk"
  goto :menu_loop
)
if "%ans%"=="3" (
  call "%~dp0start.bat" --no-open --no-pause
  pause
  goto :menu_loop
)
if "%ans%"=="4" (
  call "%~dp0stop.bat" --no-pause
  pause
  goto :menu_loop
)
if "%ans%"=="5" (
  call "%~dp0scripts\update.bat" --no-pause
  pause
  goto :menu_loop
)
if "%ans%"=="6" (
  docker compose ps -a
  echo.
  docker stats --no-stream signaflow-db signaflow-app signaflow-proxy 2>nul
  echo.
  docker compose logs --tail=20 app 2>nul
  echo.
  pause
  goto :menu_loop
)
if "%ans%"=="7" (
  echo ^>^> Menjalankan mode Dev Frontend ^(http://localhost:3000^)...
  call npm run start:dev
  pause
  goto :menu_loop
)
if "%ans%"=="0" exit /b 0
goto :menu_loop
