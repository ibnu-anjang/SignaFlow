@echo off
setlocal EnableExtensions

cd /d "%~dp0"
if /i "%~1"=="--cli" goto :cli_mode

where wscript >nul 2>&1
if not errorlevel 1 (
  if exist "%~dp0scripts\launch-ui.vbs" (
    wscript.exe "%~dp0scripts\launch-ui.vbs"
    exit /b 0
  )
)

where powershell >nul 2>&1
if not errorlevel 1 (
  if exist "%~dp0scripts\signaflow-ui.ps1" (
    start "" powershell -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "%~dp0scripts\signaflow-ui.ps1"
    exit /b 0
  )
)

:cli_mode
title SignaFlow - Status ^& Kontrol Cepat
echo [1] Buka Dashboard CMS
echo [2] Buka Layar TV Kiosk
echo [3] Nyalakan Server
echo [4] Matikan Server
echo [5] Update ^& Rebuild dari Git
echo [0] Keluar
set /p "ans=Pilihan [0-5]: "
if "%ans%"=="1" call "%~dp0start.bat"
if "%ans%"=="2" (call "%~dp0start.bat" --no-open --no-pause && start "" "https://localhost/kiosk")
if "%ans%"=="3" call "%~dp0start.bat" --no-open
if "%ans%"=="4" call "%~dp0stop.bat"
if "%ans%"=="5" call "%~dp0scripts\update.bat"
exit /b 0
