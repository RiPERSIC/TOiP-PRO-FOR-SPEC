$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path -LiteralPath '.env')) { throw 'Create .env from .env.example and set DATABASE_URL and JWT_SECRET first.' }
if (-not (Test-Path -LiteralPath '.venv/Scripts/python.exe')) {
    python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Python virtual environment creation failed' }
}
& '.venv/Scripts/python.exe' -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
& '.venv/Scripts/python.exe' -m app.bootstrap init
if ($LASTEXITCODE -ne 0) { throw 'Database initialization failed' }
& '.venv/Scripts/python.exe' -m app.bootstrap admin
if ($LASTEXITCODE -ne 0) { throw 'Administrator initialization failed' }
& '.venv/Scripts/python.exe' -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log
