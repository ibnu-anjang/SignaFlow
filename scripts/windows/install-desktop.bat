@echo off
setlocal EnableExtensions

cd /d "%~dp0\..\.."
set "REPO_DIR=%CD%"
set "CS_PATH=%REPO_DIR%\scripts\windows\SignaFlowLauncher.cs"
set "EXE_PATH=%REPO_DIR%\SignaFlowLauncher.exe"
set "EXE_NEW=%REPO_DIR%\SignaFlowLauncher.new.exe"
set "VBS_SCRIPT=%REPO_DIR%\scripts\windows\launch-ui.vbs"
set "ICON_PATH=%REPO_DIR%\public\signaflow-logo.ico"

set "SILENT=0"
if /i "%~1"=="--silent" set "SILENT=1"

title SignaFlow - Pasang Launcher ^& Shortcut Windows

set "CSC_EXE="
if exist "%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" set "CSC_EXE=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not defined CSC_EXE if exist "%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe" set "CSC_EXE=%SystemRoot%\Microsoft.NET\Framework\v4.0.30319\csc.exe"

set "TARGET_PATH="
set "TARGET_ARGS="

if defined CSC_EXE (
  if exist "%CS_PATH%" (
    echo ^>^> Membangun SignaFlowLauncher.exe berikon resmi SignaFlow...
    "%CSC_EXE%" /nologo /target:winexe /optimize+ /win32icon:"%ICON_PATH%" /out:"%EXE_NEW%" /reference:System.dll /reference:System.Drawing.dll /reference:System.Windows.Forms.dll "%CS_PATH%"
    if not errorlevel 1 (
      move /y "%EXE_NEW%" "%EXE_PATH%" >nul 2>&1
    )
    if exist "%EXE_PATH%" (
      set "TARGET_PATH=%EXE_PATH%"
      set "TARGET_ARGS="
    )
  )
)

if not defined TARGET_PATH (
  set "TARGET_PATH=wscript.exe"
  set "TARGET_ARGS=%VBS_SCRIPT%"
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$desktop = [Environment]::GetFolderPath('Desktop');" ^
  "$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs';" ^
  "foreach ($dir in @($desktop, $startMenu)) {" ^
  "  if (Test-Path $dir) {" ^
  "    $lnk = $ws.CreateShortcut((Join-Path $dir 'SignaFlow.lnk'));" ^
  "    $lnk.TargetPath = '%TARGET_PATH%';" ^
  "    if ('%TARGET_ARGS%' -ne '') { $lnk.Arguments = '\"' + '%TARGET_ARGS%' + '\"' } else { $lnk.Arguments = '' };" ^
  "    $lnk.WorkingDirectory = '%REPO_DIR%';" ^
  "    if (Test-Path '%ICON_PATH%') { $lnk.IconLocation = '%ICON_PATH%' };" ^
  "    $lnk.Description = 'SignaFlow Status, Launcher & Kontrol Server';" ^
  "    $lnk.Save();" ^
  "  }" ^
  "}"

if exist "%SystemRoot%\System32\ie4uinit.exe" (
  "%SystemRoot%\System32\ie4uinit.exe" -ClearIconCache >nul 2>&1
  "%SystemRoot%\System32\ie4uinit.exe" -show >nul 2>&1
)

if "%SILENT%"=="1" exit /b 0

echo.
echo ===================================================
echo   Shortcut GUI SignaFlow berhasil dipasang di:
echo     - Desktop     : SignaFlow.lnk ^(ikon resmi SignaFlow^)
echo     - Start Menu  : SignaFlow
echo.
echo   Tinggal klik ganda ikon SignaFlow di Desktop!
echo ===================================================
echo.
pause
