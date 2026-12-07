param([int]$Port = 8000)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path -LiteralPath '.env')) { throw 'Create .env from .env.example, then set DATABASE_URL and a random JWT_SECRET.' }
dotnet restore ToirProf.slnx --locked-mode
if ($LASTEXITCODE -ne 0) { throw '.NET restore failed' }
dotnet run --project src/Toir.Api --no-launch-profile -- --migrate
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed' }
dotnet run --project src/Toir.Api --no-build --no-launch-profile -- --seed
if ($LASTEXITCODE -ne 0) { throw 'Demo seeding failed' }
dotnet run --project src/Toir.Api --no-build --no-launch-profile --urls "http://0.0.0.0:$Port"
