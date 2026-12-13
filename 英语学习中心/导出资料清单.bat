@echo off
setlocal
chcp 65001 >nul 2>nul
cd /d "%~dp0"
set "OUT=filelist.txt"

echo.
echo   English Learning Hub - file list exporter
echo   Scanning this folder and ALL sub folders...
echo.

if exist "%OUT%" del "%OUT%"
dir /s /b /a-d * > "%OUT%"

echo   Done.
echo   Written to: %~dp0%OUT%
echo.
echo   Next steps:
echo     1. Open the website (index.html)
echo     2. Go to  "?????????"  (My Library) in the left menu
echo     3. Click  "??????????????????"  and choose this filelist.txt
echo.
pause
