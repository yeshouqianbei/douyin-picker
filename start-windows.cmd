@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or later from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
set "HOST=127.0.0.1"
set "PORT=3000"
node server.js --open
if errorlevel 1 pause
