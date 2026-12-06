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
docker compose up --build -d
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed. See docker compose logs.' }
Write-Host 'API: http://localhost:8000/api/v1'
Write-Host 'Swagger: http://localhost:8000/docs'
Write-Host 'Demo login: admin@toir-prof.ru / toir2027'
