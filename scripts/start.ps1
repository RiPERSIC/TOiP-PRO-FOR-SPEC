# Запуск всего стенда: PostgreSQL + FastAPI + веб-клиент.
# Использование: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start.ps1 [-Mode both|mock|real]
param(
    [ValidateSet('both', 'mock', 'real')]
    [string]$Mode = 'both'
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'toir-prof-backend'
$Web = Join-Path $Root 'web'
$Runtime = Join-Path $Root 'runtime'
$StateFile = Join-Path $Runtime 'processes.json'
$Local = Join-Path $Backend '.local'

function Test-Port([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Http([string]$Url, [int]$Seconds = 30) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    do {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3 -ErrorAction Stop
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) { return $true }
        } catch {
            Start-Sleep -Milliseconds 500
        }
    } while ((Get-Date) -lt $deadline)
    return $false
}

New-Item -ItemType Directory -Path $Runtime -Force | Out-Null
New-Item -ItemType Directory -Path $Local -Force | Out-Null

foreach ($port in 8000, 5173, 5174) {
    if (Test-Port $port) {
        throw "Порт $port уже занят. Остановите старые процессы: powershell -File .\scripts\stop.ps1"
    }
}

Write-Host '== PostgreSQL ==' -ForegroundColor Cyan
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Backend 'scripts\dev-db.ps1') start
if ($LASTEXITCODE -ne 0) { throw 'Не удалось запустить PostgreSQL.' }

$started = [ordered]@{ startedAt = (Get-Date).ToString('s'); mode = $Mode; api = $null; webMock = $null; webReal = $null }

Write-Host '== API ==' -ForegroundColor Cyan
$python = Join-Path $Backend '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { throw "Не найден $python. Создайте venv по docs/LOCAL-WINDOWS.md." }
$api = Start-Process -FilePath $python `
    -ArgumentList '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000', '--no-access-log' `
    -WorkingDirectory $Backend `
    -RedirectStandardOutput (Join-Path $Local 'api.out.log') `
    -RedirectStandardError (Join-Path $Local 'api.log') `
    -WindowStyle Hidden -PassThru
$started.api = $api.Id
if (-not (Wait-Http 'http://127.0.0.1:8000/health' 30)) { throw 'API не ответил на /health. Смотрите .local\api.log.' }

$node = (Get-Command node.exe -ErrorAction Stop).Source
$vite = Join-Path $Web 'node_modules\vite\bin\vite.js'
if (-not (Test-Path $vite)) { throw 'Не установлены зависимости web. Выполните: cd web; npm install' }

function Start-Web([int]$Port, [bool]$UseMock, [string]$LogName) {
    $oldMock = $env:VITE_USE_MOCK
    $oldApi = $env:VITE_API_URL
    try {
        $env:VITE_USE_MOCK = if ($UseMock) { 'true' } else { 'false' }
        $env:VITE_API_URL = if ($UseMock) { '/api' } else { 'http://localhost:8000/api/v1' }
        $process = Start-Process -FilePath $node `
            -ArgumentList $vite, '--host', '127.0.0.1', '--port', "$Port", '--strictPort' `
            -WorkingDirectory $Web `
            -RedirectStandardOutput (Join-Path $Local "$LogName.out.log") `
            -RedirectStandardError (Join-Path $Local "$LogName.log") `
            -WindowStyle Hidden -PassThru
        return $process.Id
    } finally {
        $env:VITE_USE_MOCK = $oldMock
        $env:VITE_API_URL = $oldApi
    }
}

if ($Mode -in @('both', 'mock')) {
    Write-Host '== Web (mock, 5173) ==' -ForegroundColor Cyan
    $started.webMock = Start-Web 5173 $true 'web-mock'
    if (-not (Wait-Http 'http://127.0.0.1:5173/' 30)) { throw 'Mock-клиент не запустился. Смотрите .local\web-mock.log.' }
}
if ($Mode -in @('both', 'real')) {
    Write-Host '== Web (real API, 5174) ==' -ForegroundColor Cyan
    $started.webReal = Start-Web 5174 $false 'web-real'
    if (-not (Wait-Http 'http://127.0.0.1:5174/' 30)) { throw 'Клиент с реальным API не запустился. Смотрите .local\web-real.log.' }
}

$started | ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding utf8

Write-Host ''
Write-Host 'Стенд запущен.' -ForegroundColor Green
Write-Host '  API:          http://127.0.0.1:8000/docs'
if ($Mode -in @('both', 'mock')) { Write-Host '  Mock:         http://localhost:5173' }
if ($Mode -in @('both', 'real')) { Write-Host '  Реальный API: http://localhost:5174' }
Write-Host '  Демо-вход:    admin@toir-prof.ru / toir2027'
Write-Host '  Остановка:    powershell -File .\scripts\stop.ps1'
