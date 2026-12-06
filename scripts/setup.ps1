param([int]$DatabasePort=55432,[int]$ApiPort=8000,[int]$WebPort=5173,[switch]$SkipDependencies)
. (Join-Path $PSScriptRoot 'common.ps1')
New-Item -ItemType Directory -Path $RuntimeDirectory -Force | Out-Null
$settings=$null
if (Test-Path -LiteralPath $SettingsPath) { $settings=Read-Settings; $DatabasePort=$settings.databasePort; $ApiPort=$settings.apiPort; $WebPort=$settings.webPort }
$pythonCommand=Get-Command python.exe -ErrorAction SilentlyContinue
if (-not $pythonCommand) { throw 'Установите Python 3.13 или новее и включите python.exe в PATH.' }
Invoke-Checked $pythonCommand.Source @('-c','import sys; assert sys.version_info >= (3,13), "Python 3.13+ required"')
$bundledNode=Join-Path $RuntimeDirectory 'node\node.exe'
$nodeCommand=if(Test-Path -LiteralPath $bundledNode){@{Source=$bundledNode}}else{Get-Command node.exe -ErrorAction SilentlyContinue}
if (-not $nodeCommand) { throw 'Установите Node.js LTS либо поместите node.exe в runtime\node.' }
$pgCandidates=@((Join-Path $RuntimeDirectory 'postgres\pgsql\bin'),(Join-Path $RuntimeDirectory 'postgres\bin'))
$installed=Join-Path $env:ProgramFiles 'PostgreSQL'
if(Test-Path -LiteralPath $installed){ $pgCandidates+=@(Get-ChildItem -LiteralPath $installed -Directory | Sort-Object Name -Descending | ForEach-Object { Join-Path $_.FullName 'bin' }) }
$pgBin=$pgCandidates | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'pg_ctl.exe') } | Select-Object -First 1
if(-not $pgBin){ throw 'Установите PostgreSQL 17+ либо распакуйте portable PostgreSQL в runtime\postgres\pgsql.' }
$venvPython=Join-Path $BackendDirectory '.venv\Scripts\python.exe'
if(-not(Test-Path -LiteralPath $venvPython)){ Invoke-Checked $pythonCommand.Source @('-m','venv',(Join-Path $BackendDirectory '.venv')) }
if(-not $SkipDependencies){ Invoke-Checked $venvPython @('-m','pip','install','-r',(Join-Path $BackendDirectory 'requirements.txt')) }
$vite=Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'
if(-not(Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')) -and -not(Test-Path -LiteralPath $vite)){
    if($SkipDependencies){ throw 'Отсутствуют зависимости web; повторите setup без -SkipDependencies.' }
    $packageManager=Get-Command npm.cmd -ErrorAction SilentlyContinue
    $managerArguments=@('ci','--prefix',$WebDirectory)
    if(-not $packageManager){ $packageManager=Get-Command pnpm.cmd -ErrorAction SilentlyContinue; $managerArguments=@('--dir',$WebDirectory,'install','--lockfile=false') }
    if(-not $packageManager){ throw 'Для первой установки web нужен npm (входит в Node.js) или pnpm. Готовый node_modules также поддерживается.' }
    Invoke-Checked $packageManager.Source $managerArguments
}
$envPath=Join-Path $RuntimeDirectory '.env'
if(-not(Test-Path -LiteralPath $envPath)){
    $databasePassword=New-Secret
    @("DATABASE_URL=postgresql://toir_app:${databasePassword}@127.0.0.1:${DatabasePort}/toir","JWT_SECRET=$(New-Secret 32)","CORS_ORIGINS=http://localhost:${WebPort},http://127.0.0.1:${WebPort}") | Set-Content -LiteralPath $envPath -Encoding utf8
}
Load-ServerEnvironment
$superPasswordFile=Join-Path $RuntimeDirectory 'pg-super.password'
if(-not(Test-Path -LiteralPath $superPasswordFile)){ New-Secret | Set-Content -LiteralPath $superPasswordFile -Encoding ascii }
$pgData=Join-Path $RuntimeDirectory 'postgres\pgdata'
if(-not(Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))){
    Assert-FreePort $DatabasePort
    New-Item -ItemType Directory -Path (Split-Path $pgData -Parent) -Force | Out-Null
    Invoke-Checked (Join-Path $pgBin 'initdb.exe') @('-D',$pgData,'-U','toir_setup','-A','scram-sha-256',"--pwfile=$superPasswordFile",'--encoding=UTF8','--locale=C')
}
$settings=@{ pgBin=$pgBin; python=$venvPython; node=$nodeCommand.Source; databasePort=$DatabasePort; apiPort=$ApiPort; webPort=$WebPort }
$settings | ConvertTo-Json | Set-Content -LiteralPath $SettingsPath -Encoding utf8
Start-Database $settings
$previousPgPassword=$env:PGPASSWORD
try {
    $env:PGPASSWORD=(Get-Content -LiteralPath $superPasswordFile -Raw).Trim()
    $psql=Join-Path $pgBin 'psql.exe'
    $psqlArgs=@('-h','127.0.0.1','-p',"$DatabasePort",'-U','toir_setup','-d','postgres','-v','ON_ERROR_STOP=1','-tAc')
    $roleExists=& $psql @psqlArgs "SELECT 1 FROM pg_roles WHERE rolname='toir_app'"
    if($LASTEXITCODE -ne 0){ throw 'Не удалось подключиться к отдельному кластеру установки.' }
    if(($roleExists | Out-String).Trim() -ne '1'){
        $databasePassword=([Uri]$env:DATABASE_URL).UserInfo.Split(':',2)[1]
        "CREATE ROLE toir_app LOGIN PASSWORD '$databasePassword';" | & $psql -h 127.0.0.1 -p $DatabasePort -U toir_setup -d postgres -v ON_ERROR_STOP=1 -q
        if($LASTEXITCODE -ne 0){throw 'Не удалось создать пользователя приложения.'}
    }
    $dbExists=& $psql @psqlArgs "SELECT 1 FROM pg_database WHERE datname='toir'"
    if(($dbExists | Out-String).Trim() -ne '1'){ Invoke-Checked (Join-Path $pgBin 'createdb.exe') @('-h','127.0.0.1','-p',"$DatabasePort",'-U','toir_setup','-O','toir_app','-E','UTF8','toir') }
} finally { $env:PGPASSWORD=$previousPgPassword }
$loginPath=Join-Path $RuntimeDirectory 'first-login.txt'
if(-not(Test-Path -LiteralPath $loginPath)){ @('Email=admin@toir-prof.ru',"Password=$(New-Secret 16)") | Set-Content -LiteralPath $loginPath -Encoding utf8 }
$login=@{}
foreach($line in Get-Content -LiteralPath $loginPath){ if($line -match '^([^=]+)=(.*)$'){ $login[$Matches[1]]=$Matches[2] } }
$env:BOOTSTRAP_ADMIN_EMAIL=$login.Email; $env:BOOTSTRAP_ADMIN_PASSWORD=$login.Password
Push-Location -LiteralPath $BackendDirectory
try { Invoke-Checked $venvPython @('-m','app.bootstrap','init'); Invoke-Checked $venvPython @('-m','app.bootstrap','admin') } finally { Pop-Location; Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue; Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL -ErrorAction SilentlyContinue }
Write-Host "Установка готова. Первичный вход: $loginPath"
Write-Host 'Рабочая база создана без демонстрационных записей. Запустите start.cmd.'

