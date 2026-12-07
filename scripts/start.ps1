param([string]$ApiHost='127.0.0.1',[string]$WebHost='127.0.0.1')
. (Join-Path $PSScriptRoot 'common.ps1')
if(-not(Test-Path -LiteralPath $SettingsPath)) {
    & (Join-Path $PSScriptRoot 'bootstrap.ps1')
    if($LASTEXITCODE -ne 0){throw 'Не удалось подготовить окружение.'}
}
$settings=Read-Settings
if(Test-Path -LiteralPath $StatePath){
    $existing=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if((Test-OwnedProcess $existing.api 'api') -or (Test-OwnedProcess $existing.web 'web')){throw 'Проект уже запущен. Используйте status.cmd или stop.cmd.'}
}
if(-not(Test-ProjectEnvironment $settings)){
    Write-Host 'Окружение относится к другому компьютеру. Выполняется автоматическая настройка...'
    & (Join-Path $PSScriptRoot 'setup.ps1')
    $settings=Read-Settings
}
Write-Host 'Проверка конфигурации и портов...'
Assert-FreePort $settings.apiPort; Assert-FreePort $settings.webPort
Load-ServerEnvironment
Write-Host 'Запуск PostgreSQL...'
Start-Database $settings
$started=@{root=$ProjectRoot;api=$null;web=$null;apiPort=$settings.apiPort;webPort=$settings.webPort}
try {
    Write-Host 'Запуск API...'
    $started.api=Start-OwnedProcess -Executable $settings.python -Arguments @('-m','uvicorn','app.main:app','--app-dir',$BackendDirectory,'--host',$ApiHost,'--port',"$($settings.apiPort)",'--no-access-log') -Directory $BackendDirectory -LogName 'api'
    $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
    Wait-Http "http://127.0.0.1:$($settings.apiPort)/health"
    Write-Host 'Запуск сайта...'
    $env:VITE_API_URL=if($settings.apiPort -eq 8000){'/api/v1'}else{"http://127.0.0.1:$($settings.apiPort)/api/v1"}
    $webArguments=if(Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')){
        @((Join-Path $WebDirectory 'serve.mjs'),'--host',$WebHost,'--port',"$($settings.webPort)",'--api-port',"$($settings.apiPort)")
    }else{
        @((Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'),'--host',$WebHost,'--port',"$($settings.webPort)",'--strictPort')
    }
    $started.web=Start-OwnedProcess -Executable $settings.node -Arguments $webArguments -Directory $WebDirectory -LogName 'web'
    $started | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $StatePath -Encoding utf8
    Wait-Http "http://127.0.0.1:$($settings.webPort)/"
} catch {
    Stop-OwnedProcess $started.web 'web'; Stop-OwnedProcess $started.api 'api'
    if(Test-Path -LiteralPath $StatePath){Remove-Item -LiteralPath $StatePath}
    throw
}
Write-Host "API: http://127.0.0.1:$($settings.apiPort)/docs"
Write-Host "Web: http://localhost:$($settings.webPort)"
Write-Host "Первичный вход: $(Join-Path $RuntimeDirectory 'first-login.txt')"
Write-Host 'Остановка: stop.cmd. Для телефона укажите start.cmd -ApiHost 0.0.0.0 и LAN-IP компьютера в Android.'
