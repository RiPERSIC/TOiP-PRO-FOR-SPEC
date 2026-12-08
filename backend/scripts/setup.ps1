param([int]$ApiPort = 8000, [int]$DatabasePort = 5433)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not (Test-Path -LiteralPath '.env')) {
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
    $content = [System.IO.File]::ReadAllText((Join-Path (Get-Location) '.env.example'))
    $content = $content.Replace('REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARACTERS', $secret)
    [System.IO.File]::WriteAllText((Join-Path (Get-Location) '.env'), $content, (New-Object System.Text.UTF8Encoding($false)))
}
$env:API_PORT = $ApiPort.ToString()
$env:DB_PORT = $DatabasePort.ToString()
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { throw 'Compose failed. Check docker compose logs. If port 8000 is occupied, stop the old Python API or run this script with -ApiPort 8001.' }
Write-Host "C# API: http://localhost:$ApiPort/api/v1"
Write-Host "Swagger: http://localhost:$ApiPort/docs"
Write-Host 'Demo login: admin@toir-prof.ru / toir2027'
