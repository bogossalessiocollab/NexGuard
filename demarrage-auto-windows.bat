@echo off
rem Ajoute NexGuard au demarrage de ta session Windows (dossier Demarrage de ton compte, rien d autre).
set "CIBLE=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\NexGuard.bat"
(echo @echo off& echo start "NexGuard V20" /min cmd /c "%~dp0demarrer.bat") > "%CIBLE%"
echo Demarrage automatique installe : %CIBLE%
echo Pour l enlever : supprime ce fichier.
pause
