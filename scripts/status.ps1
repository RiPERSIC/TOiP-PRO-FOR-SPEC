# Состояние стенда: порты, API, веб-клиенты, PostgreSQL.
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'toir-prof-backend'

Write-Host '== Порты ==' -ForegroundColor Cyan
foreach ($port in 55432, 8000, 5173, 5174) {
    $connection = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($connection) {
        Write-Host ("  {0}: слушает PID {1}" -f $port, $connection.OwningProcess)
    } else {
        Write-Host ("  {0}: свободен" -f $port)
    }
}

Write-Host '== HTTP ==' -ForegroundColor Cyan
foreach ($url in 'http://127.0.0.1:8000/health', 'http://127.0.0.1:5173/', 'http://127.0.0.1:5174/') {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3 -ErrorAction Stop
        Write-Host ("  {0} -> {1}" -f $url, $response.StatusCode)
    } catch {
        Write-Host ("  {0} -> недоступен" -f $url)
    }
}

Write-Host '== PostgreSQL ==' -ForegroundColor Cyan
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Backend 'scripts\dev-db.ps1') status
exit 0
