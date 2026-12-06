@echo off
title NexGuard V20
cd /d "%~dp0"
if not exist ".env" (
  echo [NexGuard] Fichier .env absent. Lance d abord configurer-token.bat
  pause
  exit /b 1
)
if not exist "node_modules\discord.js" call npm install --omit=dev
:boucle
echo [%date% %time%] Demarrage de NexGuard...
call npm start
echo [%date% %time%] NexGuard s est arrete (code %errorlevel%). Redemarrage dans 10 secondes. Ferme cette fenetre pour l arreter.
timeout /t 10 /nobreak >nul
goto boucle
