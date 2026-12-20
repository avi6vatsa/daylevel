@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Daylevel needs Node.js. Get it from https://nodejs.org, then open this file again.
  pause
  exit /b 1
)
node bin\daylevel.js
if errorlevel 1 pause
