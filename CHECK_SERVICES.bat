@echo off
setlocal
chcp 65001 >nul
title Awaaz Business - CHECK_SERVICES
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 24 LTS from https://nodejs.org and run this again.
  pause
  exit /b 1
)
if not exist node_modules\mongodb (
  echo Run START_AWAAZ.bat once first to install the application.
  pause
  exit /b 1
)
node "scripts\check-services.js" %*
pause
