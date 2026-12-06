@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup.ps1" %*
set "TOIR_EXIT=%ERRORLEVEL%"
if not "%TOIR_EXIT%"=="0" pause
exit /b %TOIR_EXIT%
