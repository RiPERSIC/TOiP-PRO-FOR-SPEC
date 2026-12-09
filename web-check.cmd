@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\web-check.ps1" %*
set "TOIR_EXIT=%ERRORLEVEL%"
if not "%TOIR_EXIT%"=="0" pause
exit /b %TOIR_EXIT%
