# Остановка стенда: веб-клиенты, API и PostgreSQL.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'toir-prof-backend'
$StateFile = Join-Path $Root 'runtime\processes.json'

function Stop-Tree([int]$ProcessId) {
    if ($ProcessId -and (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) {
        & taskkill.exe /PID $ProcessId /T /F 2>$null | Out-Null
    }
}

function Stop-Port([int]$Port, [string[]]$Allowed) {
    $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $connection) { return }
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($connection.OwningProcess)" -ErrorAction SilentlyContinue
    if ($owner -and ($Allowed | Where-Object { $owner.CommandLine -match $_ })) {
        Stop-Tree $connection.OwningProcess
    }
}

if (Test-Path $StateFile) {
    $state = Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json
    foreach ($id in @($state.webMock, $state.webReal, $state.api)) {
        if ($id) { Stop-Tree ([int]$id) }
    }
    Remove-Item -LiteralPath $StateFile -Force
}

# Страховка, если state-файл потерян: останавливаем только процессы этого проекта.
Stop-Port 5173 @('toir-prof', 'vite')
Stop-Port 5174 @('toir-prof', 'vite')
Stop-Port 8000 @('toir-prof', 'uvicorn')

Write-Host '== PostgreSQL ==' -ForegroundColor Cyan
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Backend 'scripts\dev-db.ps1') stop
Write-Host 'Стенд остановлен.' -ForegroundColor Green
exit 0
