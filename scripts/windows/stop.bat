@echo off
setlocal EnableExtensions

cd /d "%~dp0\..\.."
title SignaFlow - Stop Server

set "NO_PAUSE=0"
if /i "%~1"=="--no-pause" set "NO_PAUSE=1"

echo ^>^> Menghentikan container SignaFlow secara aman ^(volume data tetap terjaga^)...
docker compose down

echo.
echo ^>^> Status container saat ini:
docker compose ps -a

if "%NO_PAUSE%"=="0" pause
exit /b 0
