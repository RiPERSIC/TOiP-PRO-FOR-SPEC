param([switch]$SkipBackend, [switch]$SkipDesktop, [switch]$SkipWeb, [switch]$SkipAndroid)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) { & (Join-Path $PSScriptRoot 'setup.ps1') }
$settings = Read-Settings
Load-ServerEnvironment
Start-Database $settings

if (-not $SkipBackend) {
    Write-Host '== Тесты C# API (78) ==' -ForegroundColor Cyan
    $target = Get-CSharpConnection 'toir_test_csharp'
    Initialize-CSharpDatabase $settings $target
    $previousTestUrl = $env:TEST_DATABASE_URL
    $env:TEST_DATABASE_URL = $target.ConnectionString
    try {
        Invoke-Checked $settings.dotnet @('test', (Join-Path $BackendDirectory 'ToirProf.slnx'), '-c', 'Release')
    } finally {
        $env:TEST_DATABASE_URL = $previousTestUrl
    }
}

if (-not $SkipDesktop) {
    Write-Host '== Тесты Avalonia desktop (114) ==' -ForegroundColor Cyan
    Invoke-Checked $settings.dotnet @('test', (Join-Path $DesktopDirectory 'Toir.Prof.Desktop.sln'), '-c', 'Release')
}

if (-not $SkipWeb) {
    Write-Host '== Тесты web (110) ==' -ForegroundColor Cyan
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) { throw 'Не найден npm. Установите Node.js 20 или новее.' }
    Push-Location -LiteralPath $WebDirectory
    try {
        Invoke-Checked $npm.Source @('test')
    } finally {
        Pop-Location
    }
}

if (-not $SkipAndroid) {
    Write-Host '== Тесты Android ==' -ForegroundColor Cyan
    Set-AndroidEnvironment | Out-Null
    Push-Location -LiteralPath $AndroidDirectory
    try {
        Invoke-Checked (Join-Path $AndroidDirectory 'gradlew.bat') @(':app:testDebugUnitTest', '--no-daemon', '--console=plain')
    } finally {
        Pop-Location
    }
}

Write-Host 'Все тесты пройдены.' -ForegroundColor Green
