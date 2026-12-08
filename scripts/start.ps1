param(
    [string]$ApiHost='127.0.0.1',
    [string]$WebHost='127.0.0.1',
    [switch]$Desktop,
    [switch]$WithCSharp # оставлен для совместимости со старыми ярлыками
)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) {
    & (Join-Path $PSScriptRoot 'bootstrap.ps1')
}
$settings = Read-Settings
if (Test-Path -LiteralPath $StatePath) {
    $existing = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if ((Test-OwnedProcess (ConvertTo-ProcessRecord $existing.api) 'api') -or
        (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.csharp) 'csharp') -or
        (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.web) 'web') -or
        (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.webMock) 'web') -or
        (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.webReal) 'web')) {
        throw 'Проект уже запущен. Используйте status.cmd или stop.cmd.'
    }
}
if (-not (Test-ProjectEnvironment $settings)) {
    Write-Host 'Окружение не готово. Выполняется автоматическая настройка...'
    & (Join-Path $PSScriptRoot 'setup.ps1')
    $settings = Read-Settings
}
Write-Host 'Проверка конфигурации и портов...'
Assert-FreePort $settings.apiPort
Assert-FreePort $settings.webPort
Load-ServerEnvironment
Write-Host 'Запуск PostgreSQL...'
Start-Database $settings

$apiProject = Join-Path $BackendDirectory 'src\Toir.Api\Toir.Api.csproj'
$apiTarget = Get-CSharpConnection 'toir_csharp'
Initialize-CSharpDatabase $settings $apiTarget
$previousDatabaseUrl = $env:DATABASE_URL
$env:DATABASE_URL = $apiTarget.ConnectionString
try {
    Write-Host 'Подготовка схемы и демо-данных...'
    Invoke-Checked $settings.dotnet @('run', '--project', $apiProject, '-c', 'Release', '--no-launch-profile', '--', '--migrate')
    Invoke-Checked $settings.dotnet @('run', '--project', $apiProject, '-c', 'Release', '--no-build', '--no-launch-profile', '--', '--seed')

    $started = @{ root = $ProjectRoot; api = $null; web = $null; apiPort = $settings.apiPort; webPort = $settings.webPort }
    try {
        Write-Host 'Запуск C# API...'
        $started.api = Start-OwnedProcess -Executable $settings.dotnet -Arguments @(
            'run', '--project', $apiProject, '-c', 'Release', '--no-launch-profile',
            '--', '--urls', "http://${ApiHost}:$($settings.apiPort)"
        ) -Directory $BackendDirectory -LogName 'api'
        $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
        Wait-Http "http://127.0.0.1:$($settings.apiPort)/health"

        Write-Host 'Запуск сайта...'
        $webApiPort = $settings.apiPort
        $previousViteApiUrl = $env:VITE_API_URL
        $previousViteProxyTarget = $env:VITE_PROXY_TARGET
        $env:VITE_API_URL = '/api/v1'
        $env:VITE_PROXY_TARGET = "http://127.0.0.1:$webApiPort"
        $webArguments = if (Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')) {
            @((Join-Path $WebDirectory 'serve.mjs'), '--host', $WebHost, '--port', "$($settings.webPort)", '--api-port', "$webApiPort")
        } else {
            @((Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'), '--host', $WebHost, '--port', "$($settings.webPort)", '--strictPort')
        }
        try {
            $started.web = Start-OwnedProcess -Executable $settings.node -Arguments $webArguments -Directory $WebDirectory -LogName 'web'
        } finally {
            $env:VITE_API_URL = $previousViteApiUrl
            $env:VITE_PROXY_TARGET = $previousViteProxyTarget
        }
        $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
        Wait-Http "http://127.0.0.1:$($settings.webPort)/"
    } catch {
        Stop-OwnedProcess $started.web 'web'
        Stop-OwnedProcess $started.api 'api'
        if (Test-Path -LiteralPath $StatePath) { Remove-Item -LiteralPath $StatePath }
        throw
    }
} finally {
    $env:DATABASE_URL = $previousDatabaseUrl
}

Write-Host "API: http://127.0.0.1:$($settings.apiPort)/docs"
Write-Host "Web: http://localhost:$($settings.webPort)"
Write-Host 'Демо-вход: admin@toir-prof.ru / toir2027'
Write-Host 'Остановка: stop.cmd. Для телефона: start.cmd -ApiHost 0.0.0.0 и LAN-IP компьютера в Android.'

if ($Desktop) {
    $desktopExe = Join-Path $DistDirectory 'desktop\win-x64\Toir.Prof.Desktop.exe'
    $previousApiUrl = $env:TOIR_API_URL
    $env:TOIR_API_URL = "http://127.0.0.1:$($settings.apiPort)/api/v1"
    try {
        if (Test-Path -LiteralPath $desktopExe) {
            Start-Process -FilePath $desktopExe -WorkingDirectory (Split-Path -Parent $desktopExe) | Out-Null
            Write-Host 'Десктоп запущен из dist\desktop.'
        } else {
            $desktopProject = Join-Path $DesktopDirectory 'src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj'
            Start-Process -FilePath $settings.dotnet -ArgumentList "run --project `"$desktopProject`" -c Release" -WorkingDirectory $DesktopDirectory | Out-Null
            Write-Host 'Десктоп запущен через dotnet run.'
        }
    } finally {
        $env:TOIR_API_URL = $previousApiUrl
    }
}
