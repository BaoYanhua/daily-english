@echo off
title 英语学习中心 v2
cd /d "%~dp0"

netstat -ano | findstr ":8080" | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
  start "" "http://127.0.0.1:8080"
  timeout /t 2 >nul
  exit /b 0
)

echo.
echo   正在启动英语学习中心...
echo.

start "" "http://127.0.0.1:8080"

echo   浏览器马上打开 http://127.0.0.1:8080
echo.
echo   ==============================================
echo    这个黑窗口就是网站服务本身
echo    把它最小化，不要关；关掉网站就打不开了
echo   ==============================================
echo.

node src\server\index.ts

echo.
echo   服务已停止。按任意键关闭。
pause >nul