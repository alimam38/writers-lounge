@echo off
cd /d "%~dp0"
call npm run build
if errorlevel 1 (
  echo.
  echo The build failed, so the studio was not opened. Read the messages above.
  pause
  exit /b 1
)
node scripts\serve.mjs --open
pause
