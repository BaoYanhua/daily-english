@echo off
setlocal
chcp 65001 >nul 2>nul
cd /d "%~dp0"
set "PORT=8123"
set "SRV="

where py >nul 2>nul
if not errorlevel 1 set "SRV=py -3 -m http.server %PORT% --bind 127.0.0.1"

if not defined SRV (
  where python >nul 2>nul
  if not errorlevel 1 set "SRV=python -m http.server %PORT% --bind 127.0.0.1"
)

if not defined SRV (
  where node >nul 2>nul
  if not errorlevel 1 set "SRV=node server.js %PORT%"
)

if not defined SRV (
  echo.
  echo   [ERROR] Python or Node.js not found.
  echo.
  echo   You can still double-click index.html to use the app,
  echo   but the microphone / recording feature may not work.
  echo.
  pause
  exit /b 1
)

echo.
echo   English Learning Hub - recording mode
echo   Starting local server on port %PORT% ...
echo.

start "ELS-Server" /min cmd /k "%SRV%"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:%PORT%/"

echo   Opened: http://127.0.0.1:%PORT%/
echo   A minimized window named "ELS-Server" is running the server.
echo   Close that window to stop it.
echo.
timeout /t 4 /nobreak >nul
exit /b 0
