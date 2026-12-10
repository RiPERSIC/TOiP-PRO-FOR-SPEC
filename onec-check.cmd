@echo off
setlocal
"%WINDIR%\SysWOW64\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -File "%~dp0onec\smoke.ps1" %*
exit /b %errorlevel%
