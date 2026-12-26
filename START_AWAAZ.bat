@echo off
setlocal
chcp 65001 >nul
title Awaaz Business - START_AWAAZ
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 24 LTS from https://nodejs.org and run this again.
  pause
  exit /b 1
)
node "scripts\launch.js" %*
pause
