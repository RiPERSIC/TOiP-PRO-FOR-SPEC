. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) {
    Write-Host 'Окружение не подготовлено. Запустите setup.cmd.'
    exit 1
}
$settings = Read-Settings
if (Test-Path -LiteralPath $StatePath) {
    $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    $entries = @(
        @{ Name = 'api'; Record = (ConvertTo-ProcessRecord $state.api); Kind = 'api' },
        @{ Name = 'web'; Record = (ConvertTo-ProcessRecord $state.web); Kind = 'web' }
    )
    # Старые state-файлы хранили C# API отдельно и два web-процесса.
    if ($state.csharp) { $entries += @{ Name = 'csharp'; Record = (ConvertTo-ProcessRecord $state.csharp); Kind = 'csharp' } }
    if ($state.webMock) { $entries += @{ Name = 'webMock'; Record = (ConvertTo-ProcessRecord $state.webMock); Kind = 'web' } }
    if ($state.webReal) { $entries += @{ Name = 'webReal'; Record = (ConvertTo-ProcessRecord $state.webReal); Kind = 'web' } }
    foreach ($entry in $entries) { Write-Host ("{0}: {1}" -f $entry.Name, (Test-OwnedProcess $entry.Record $entry.Kind)) }
} else {
    Write-Host 'API/Web: state-файл отсутствует.'
}
$pgData = Join-Path $RuntimeDirectory 'postgres\pgdata'
& (Join-Path $settings.pgBin 'pg_ctl.exe') -D $pgData status *> $null
if ($LASTEXITCODE -eq 0) {
    Write-Host 'PostgreSQL: True'
} else {
    Write-Host 'PostgreSQL: False'
}
$urls = @("http://127.0.0.1:$($settings.apiPort)/health", "http://127.0.0.1:$($settings.webPort)/")
foreach ($url in $urls) {
    try { Wait-Http $url 3; Write-Host "$url -> 200" } catch { Write-Host "$url -> недоступен" }
}
