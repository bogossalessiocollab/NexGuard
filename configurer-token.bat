@echo off
cd /d "%~dp0"
if not exist ".env" copy ".env.example" ".env" >nul
echo Colle ton DISCORD_TOKEN et ton CLIENT_ID apres les signes = puis enregistre (Ctrl+S) et ferme le Bloc-notes.
notepad ".env"
