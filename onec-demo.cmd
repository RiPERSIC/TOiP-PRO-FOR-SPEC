@echo off
cd /d "%~dp0"
echo Local 1C simulator. This does not start or install the 1C platform.
echo Set ONEC_URL=http://127.0.0.1:8091 in runtime\.env and restart the API.
python -m qa.onec_demo %*
exit /b %errorlevel%
