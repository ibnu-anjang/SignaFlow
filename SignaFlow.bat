@echo off
setlocal EnableExtensions

cd /d "%~dp0"
if /i "%~1"=="--cli" goto :cli_mode

if exist "%~dp0SignaFlowLauncher.new.exe" (
  move /y "%~dp0SignaFlowLauncher.new.exe" "%~dp0SignaFlowLauncher.exe" >nul 2>&1
)

if not exist "%~dp0SignaFlowLauncher.exe" (
  if exist "%~dp0scripts\windows\install-desktop.bat" call "%~dp0scripts\windows\install-desktop.bat" --silent >nul 2>&1
)

if exist "%~dp0SignaFlowLauncher.exe" (
  start "" "%~dp0SignaFlowLauncher.exe"
  exit /b 0
)

where wscript >nul 2>&1
if not errorlevel 1 (
  if exist "%~dp0scripts\windows\launch-ui.vbs" (
    wscript.exe "%~dp0scripts\windows\launch-ui.vbs"
    exit /b 0
  )
)

where powershell >nul 2>&1
if not errorlevel 1 (
  if exist "%~dp0scripts\windows\signaflow-ui.ps1" (
    start "" powershell -NoProfile -ExecutionPolicy Bypass -STA -WindowStyle Hidden -File "%~dp0scripts\windows\signaflow-ui.ps1"
    exit /b 0
  )
)

:cli_mode
title SignaFlow - Status ^& Kontrol Cepat

if not exist ".env" (
  if exist ".env.example" copy ".env.example" ".env" >nul
)

set "APP_URL=https://localhost"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%~A"=="NEXT_PUBLIC_APP_URL" set "APP_URL=%%~B"
  )
)
set "APP_URL=%APP_URL:"=%"
set "APP_URL=%APP_URL: =%"
set "CMS_URL=%APP_URL%/dashboard"
set "KIOSK_URL=%APP_URL%/kiosk"

call :check_status
if "%RUNNING%"=="1" goto :menu_loop

cls
echo ====================================================
echo   SignaFlow - Status ^& Kontrol Cepat
echo ====================================================
echo.
echo Status saat ini : MATI (Belum berjalan)
echo Otomatis menyalakan SignaFlow sekarang...
echo.

call :do_start "1"
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)

echo.
echo Pilih langkah selanjutnya:
echo   [M] Masuk ke Menu Kontrol (Buka Kiosk / Stop / Update)
echo   [Enter] Tutup jendela ini (Server tetap berjalan)
echo.
set "choice="
set /p "choice=Pilihan [M/Enter]: "
if /i "%choice%"=="m" goto :menu_loop
exit /b 0

:menu_loop
cls
call :check_status
echo ====================================================
echo   SignaFlow - Status ^& Kontrol Cepat
echo ====================================================
echo.
if "%RUNNING%"=="1" goto :menu_show_active
echo   Status Server   : MATI
goto :menu_after_status

:menu_show_active
echo   Status Server   : AKTIF (%RUN_HEALTH%)
echo   Dashboard CMS   : %CMS_URL%
echo   Layar TV Kiosk  : %KIOSK_URL%

:menu_after_status
echo.
echo   Pilih aksi:
echo     [1] Buka Dashboard CMS di Browser
echo     [2] Buka Layar TV Kiosk (/kiosk)
echo     [3] Matikan Server (Stop)
echo     [4] Nyalakan Server (Start)
echo     [5] Update ^& Rebuild dari Git
echo     [0] Keluar (tutup jendela ini)
echo.
set "ans="
set /p "ans=  Pilihan [0-5]: "
echo.

if "%ans%"=="" exit /b 0
if "%ans%"=="0" exit /b 0
if "%ans%"=="1" goto :opt_open_cms
if "%ans%"=="2" goto :opt_open_kiosk
if "%ans%"=="3" goto :opt_stop
if "%ans%"=="4" goto :opt_start
if "%ans%"=="5" goto :opt_update

echo   Pilihan tidak dikenal.
timeout /t 1 /nobreak >nul
goto :menu_loop

:opt_open_cms
call :check_status
if "%RUNNING%"=="0" (
  call :do_start "1"
) else (
  start "" "%CMS_URL%"
)
goto :menu_loop

:opt_open_kiosk
call :check_status
if "%RUNNING%"=="0" (
  call :do_start "0"
)
start "" "%KIOSK_URL%"
goto :menu_loop

:opt_stop
call :do_stop
echo.
pause
goto :menu_loop

:opt_start
call :check_status
if not "%RUNNING%"=="1" goto :opt_start_run
echo   Server sudah AKTIF di %CMS_URL% (tidak membuka browser baru).
echo.
pause
goto :menu_loop

:opt_start_run
call :do_start "1"
echo.
pause
goto :menu_loop

:opt_update
call "%~dp0scripts\windows\update.bat" --no-pause
echo.
echo   Tekan tombol apa saja untuk memuat ulang menu versi terbaru...
pause >nul
"%~f0" --cli
exit /b 0

:check_status
set "RUNNING=0"
set "RUN_HEALTH=Mati"
where docker >nul 2>&1
if errorlevel 1 goto :eof
docker info >nul 2>&1
if errorlevel 1 goto :eof
for /f "usebackq delims=" %%S in (`docker inspect -f "{{.State.Running}}" signaflow-app 2^>nul`) do (
  if /i "%%S"=="true" set "RUNNING=1"
)
if "%RUNNING%"=="1" (
  set "RUN_HEALTH=running"
  for /f "usebackq delims=" %%H in (`docker inspect -f "{{.State.Health.Status}}" signaflow-app 2^>nul`) do (
    if not "%%H"=="" set "RUN_HEALTH=%%H"
  )
)
goto :eof

:do_start
set "OPEN_AFTER=%~1"
call "%~dp0scripts\windows\start.bat" --no-open --bg
if errorlevel 1 exit /b 1
if "%OPEN_AFTER%"=="1" start "" "%CMS_URL%"
exit /b 0

:do_stop
call "%~dp0scripts\windows\stop.bat" --no-pause
goto :eof
