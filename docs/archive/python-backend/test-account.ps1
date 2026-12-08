. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) {
    & (Join-Path $PSScriptRoot 'bootstrap.ps1')
    exit $LASTEXITCODE
}
$settings = Read-Settings
if (-not (Test-ProjectEnvironment $settings)) {
    & (Join-Path $PSScriptRoot 'setup.ps1')
    $settings = Read-Settings
}
Load-ServerEnvironment
Start-Database $settings
Push-Location -LiteralPath $BackendDirectory
try {
    Invoke-Checked $settings.python @('-m','app.bootstrap','init')
    Invoke-Checked $settings.python @('-m','app.bootstrap','test')
} finally { Pop-Location }
$loginPath = Join-Path $RuntimeDirectory 'test-login.txt'
Write-Host "Тестовая учетная запись готова: $loginPath"
if (Test-Path -LiteralPath $loginPath) { Get-Content -LiteralPath $loginPath | Write-Host }
