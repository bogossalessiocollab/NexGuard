@echo off
cd /d "%~dp0"
call npm install || exit /b 1
call npm run check || exit /b 1
call npm test || exit /b 1
