param([string]$ApiHost='127.0.0.1',[string]$WebHost='127.0.0.1',[switch]$WithCSharp,[int]$CSharpPort=5188,[switch]$Desktop)
. (Join-Path $PSScriptRoot 'common.ps1')
if(-not(Test-Path -LiteralPath $SettingsPath)) {
    & (Join-Path $PSScriptRoot 'bootstrap.ps1')
    if($LASTEXITCODE -ne 0){throw 'Не удалось подготовить окружение.'}
}
$settings=Read-Settings
if(Test-Path -LiteralPath $StatePath){
    $existing=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if((Test-OwnedProcess (ConvertTo-ProcessRecord $existing.api) 'api') -or
       (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.web) 'web') -or
       (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.webMock) 'web') -or
       (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.webReal) 'web') -or
       (Test-OwnedProcess (ConvertTo-ProcessRecord $existing.csharp) 'csharp')){throw 'Проект уже запущен. Используйте status.cmd или stop.cmd.'}
}
if(-not(Test-ProjectEnvironment $settings)){
    Write-Host 'Окружение относится к другому компьютеру. Выполняется автоматическая настройка...'
    & (Join-Path $PSScriptRoot 'setup.ps1')
    $settings=Read-Settings
}
Write-Host 'Проверка конфигурации и портов...'
Assert-FreePort $settings.apiPort; Assert-FreePort $settings.webPort
if ($WithCSharp) { Assert-FreePort $CSharpPort }
Load-ServerEnvironment
Write-Host 'Запуск PostgreSQL...'
Start-Database $settings

$csharpProject = Join-Path $CSharpDirectory 'src\Toir.Api\Toir.Api.csproj'
$desktopProject = Join-Path $DesktopDirectory 'src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj'
$dotnet = $null
$csharpTarget = $null
if ($WithCSharp) {
    if (-not (Test-Path -LiteralPath $csharpProject)) { throw 'Каталог toir-prof-csharp не найден. Запуск C# API отменён.' }
    $dotnet = Find-DotnetExecutable
    if (-not $dotnet) { throw '.NET SDK не найден. Установите .NET 10 или уберите -WithCSharp.' }
    Write-Host 'Подготовка базы toir_csharp...'
    $csharpTarget = Get-CSharpConnection
    Initialize-CSharpDatabase $settings $csharpTarget
    $previousDatabaseUrl = $env:DATABASE_URL
    $env:DATABASE_URL = $csharpTarget.ConnectionString
    try {
        Invoke-Checked $dotnet @('run', '--project', $csharpProject, '-c', 'Release', '--', '--migrate')
        Invoke-Checked $dotnet @('run', '--project', $csharpProject, '-c', 'Release', '--', '--seed')
    } finally {
        $env:DATABASE_URL = $previousDatabaseUrl
    }
}

$started=@{root=$ProjectRoot;api=$null;csharp=$null;web=$null;apiPort=$settings.apiPort;csharpPort=$CSharpPort;webPort=$settings.webPort}
try {
    Write-Host 'Запуск API...'
    $started.api=Start-OwnedProcess -Executable $settings.python -Arguments @('-m','uvicorn','app.main:app','--app-dir',$BackendDirectory,'--host',$ApiHost,'--port',"$($settings.apiPort)",'--no-access-log') -Directory $BackendDirectory -LogName 'api'
    $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
    Wait-Http "http://127.0.0.1:$($settings.apiPort)/health"
    Write-Host 'Запуск сайта...'
    # Веб всегда ходит на относительный /api/v1; прокси ведёт на Python API
    # или на C# API при -WithCSharp.
    $webApiPort=if($WithCSharp){$CSharpPort}else{$settings.apiPort}
    $previousViteApiUrl=$env:VITE_API_URL
    $previousViteProxyTarget=$env:VITE_PROXY_TARGET
    $env:VITE_API_URL='/api/v1'
    $env:VITE_PROXY_TARGET="http://127.0.0.1:$webApiPort"
    $webArguments=if(Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')){
        @((Join-Path $WebDirectory 'serve.mjs'),'--host',$WebHost,'--port',"$($settings.webPort)",'--api-port',"$webApiPort")
    }else{
        @((Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'),'--host',$WebHost,'--port',"$($settings.webPort)",'--strictPort')
    }
    try {
        $started.web=Start-OwnedProcess -Executable $settings.node -Arguments $webArguments -Directory $WebDirectory -LogName 'web'
    } finally {
        $env:VITE_API_URL=$previousViteApiUrl
        $env:VITE_PROXY_TARGET=$previousViteProxyTarget
    }
    $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
    Wait-Http "http://127.0.0.1:$($settings.webPort)/"
    if ($WithCSharp) {
        Write-Host 'Запуск C# API...'
        $previousDatabaseUrl = $env:DATABASE_URL
        $previousUrls = $env:ASPNETCORE_URLS
        $env:DATABASE_URL = $csharpTarget.ConnectionString
        $env:ASPNETCORE_URLS = "http://127.0.0.1:$CSharpPort"
        try {
            $started.csharp = Start-OwnedProcess -Executable $dotnet -Arguments @('run', '--project', $csharpProject, '-c', 'Release', '--no-build') -Directory $CSharpDirectory -LogName 'csharp'
        } finally {
            $env:DATABASE_URL = $previousDatabaseUrl
            $env:ASPNETCORE_URLS = $previousUrls
        }
        $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
        Wait-Http "http://127.0.0.1:$CSharpPort/health"
    }
} catch {
    Stop-OwnedProcess $started.csharp 'csharp'; Stop-OwnedProcess $started.web 'web'; Stop-OwnedProcess $started.api 'api'
    if(Test-Path -LiteralPath $StatePath){Remove-Item -LiteralPath $StatePath}
    throw
}
Write-Host "API: http://127.0.0.1:$($settings.apiPort)/docs"
Write-Host "Web: http://localhost:$($settings.webPort)"
if ($WithCSharp) { Write-Host "C# API: http://127.0.0.1:$CSharpPort/api/v1 (docs: /openapi.json)" }
Write-Host "Первичный вход: $(Join-Path $RuntimeDirectory 'first-login.txt')"
Write-Host 'Остановка: stop.cmd. Для телефона укажите start.cmd -ApiHost 0.0.0.0 и LAN-IP компьютера в Android.'
if ($Desktop) {
    if (-not (Test-Path -LiteralPath $desktopProject)) {
        Write-Warning 'Каталог desktop-csharp не найден: десктоп не запущен.'
    } elseif (-not $dotnet) {
        $dotnet = Find-DotnetExecutable
    }
    if ($dotnet -and (Test-Path -LiteralPath $desktopProject)) {
        $previousApiUrl = $env:TOIR_API_URL
        if ($WithCSharp) { $env:TOIR_API_URL = "http://127.0.0.1:$CSharpPort/api/v1" }
        try {
            $desktopArguments = @('run', '--project', $desktopProject, '-c', 'Release') |
                ForEach-Object { Quote-ProcessArgument $_ }
            Start-Process -FilePath $dotnet -ArgumentList ($desktopArguments -join ' ') -WorkingDirectory $DesktopDirectory | Out-Null
            Write-Host 'Десктоп запущен. Адрес API: ' -NoNewline
            Write-Host $(if ($WithCSharp) { "http://127.0.0.1:$CSharpPort/api/v1" } else { 'по настройкам клиента (по умолчанию 8000)' })
        } finally {
            $env:TOIR_API_URL = $previousApiUrl
        }
    }
}
