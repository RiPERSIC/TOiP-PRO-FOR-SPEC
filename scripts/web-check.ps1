param(
    [switch]$Headed,
    [string]$Browser = 'auto',
    [string]$Url = '',
    [switch]$NoReport
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) { throw 'Сначала выполните setup.cmd.' }
$settings = Read-Settings
if (-not $Url) { $Url = "http://localhost:$($settings.webPort)" }

$reachable = $false
try {
    Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 5 | Out-Null
    $reachable = $true
} catch {}
if (-not $reachable) {
    throw "Веб-клиент не отвечает на $Url. Запустите start.cmd и повторите проверку."
}

$python = Join-Path $ProjectRoot 'qa\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    Invoke-Checked 'python' @('-m', 'venv', (Join-Path $ProjectRoot 'qa\.venv'))
}
Write-Host 'Подготовка Python-зависимостей для браузерной проверки...' -ForegroundColor Cyan
Invoke-Checked $python @(
    '-m', 'pip', 'install', '--disable-pip-version-check', '-q',
    '-r', (Join-Path $ProjectRoot 'qa\requirements.txt'),
    '-r', (Join-Path $ProjectRoot 'qa\requirements-web.txt')
)

$arguments = @(
    (Join-Path $ProjectRoot 'qa\web_scan.py'),
    '--url', $Url,
    '--browser', $Browser
)
if ($Headed) { $arguments += '--headed' }
if ($NoReport) { $arguments += '--no-report' }

Push-Location -LiteralPath $ProjectRoot
try {
    Invoke-Checked $python $arguments
} finally {
    Pop-Location
}
