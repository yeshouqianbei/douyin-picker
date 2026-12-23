@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22.13 or later from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
set "PORT=3001"
node server.js --mobile --open
if errorlevel 1 pause
