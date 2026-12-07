param([int]$DatabasePort=55432,[int]$ApiPort=8000,[int]$WebPort=5173,[switch]$SkipDependencies)
. (Join-Path $PSScriptRoot 'common.ps1')
New-Item -ItemType Directory -Path $RuntimeDirectory -Force | Out-Null
if (Test-Path -LiteralPath $SettingsPath) {
    try {
        $existing = Read-Settings
        $DatabasePort = $existing.databasePort
        $ApiPort = $existing.apiPort
        $WebPort = $existing.webPort
    } catch {}
}
$python = Find-PythonExecutable
if (-not $python) { throw 'Установите Python 3.13 или новее и включите python.exe в PATH.' }
Invoke-Checked $python @('-c','import sys; assert sys.version_info >= (3,13), "Python 3.13+ required"')
$node = Find-NodeExecutable
if (-not $node) { throw 'Установите Node.js LTS либо поместите node.exe в runtime\node.' }
$pgBin = Find-PostgresBin
if (-not $pgBin) { throw 'Установите PostgreSQL 17+ либо распакуйте portable PostgreSQL в runtime\postgres\pgsql.' }

$venvDirectory = Join-Path $BackendDirectory '.venv'
$venvPython = Join-Path $venvDirectory 'Scripts\python.exe'
if (-not (Test-VenvPython $venvPython)) {
    if (Test-Path -LiteralPath $venvDirectory) {
        # A venv copied from another user/computer has an absolute pyvenv.cfg.
        # Rewriting it keeps already installed packages and avoids a reinstall.
        if (Repair-VenvConfig $venvDirectory $python) {
            Write-Host 'Виртуальное окружение Python привязано к текущему компьютеру.'
        } else {
            Remove-Item -LiteralPath $venvDirectory -Recurse -Force
        }
    }
}
if (-not (Test-VenvPython $venvPython)) {
    Invoke-Checked $python @('-m','venv',$venvDirectory)
}
$dependenciesReady = $false
try {
    & $venvPython -c "import fastapi, uvicorn, psycopg" 2>$null | Out-Null
    $dependenciesReady = ($LASTEXITCODE -eq 0)
} catch {}
if (-not $SkipDependencies -or -not $dependenciesReady) {
    Invoke-Checked $venvPython @('-m','pip','install','-r',(Join-Path $BackendDirectory 'requirements.txt'))
}
$vite = Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'
if (-not(Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')) -and -not(Test-Path -LiteralPath $vite)){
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
if (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION')) {
    $dataVersion=(Get-Content -LiteralPath (Join-Path $pgData 'PG_VERSION') -Raw).Trim()
    $serverVersion=(& (Join-Path $pgBin 'postgres.exe') --version | Out-String)
    $dataMajor=($dataVersion.Split('.')[0])
    $binMajor=$null
    if ($serverVersion -match '(\d+)\.') { $binMajor=$Matches[1] }
    if ($binMajor -and $binMajor -ne $dataMajor) {
        throw "База данных создана PostgreSQL $dataMajor, а найден сервер PostgreSQL $binMajor. Скопируйте runtime\postgres\pgsql с исходного компьютера или используйте совместимую версию."
    }
}
if(-not(Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))){
    Assert-FreePort $DatabasePort
    New-Item -ItemType Directory -Path (Split-Path $pgData -Parent) -Force | Out-Null
    Invoke-Checked (Join-Path $pgBin 'initdb.exe') @('-D',$pgData,'-U','toir_setup','-A','scram-sha-256',"--pwfile=$superPasswordFile",'--encoding=UTF8','--locale=C')
}
$settings=@{ pgBin=(Get-StoredPath $pgBin); python=(Get-StoredPath $venvPython); node=(Get-StoredPath $node); databasePort=$DatabasePort; apiPort=$ApiPort; webPort=$WebPort }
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
try { Invoke-Checked $venvPython @('-m','app.bootstrap','init'); Invoke-Checked $venvPython @('-m','app.bootstrap','admin'); Invoke-Checked $venvPython @('-m','app.bootstrap','test') } finally { Pop-Location; Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue; Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL -ErrorAction SilentlyContinue }
Write-Host "Установка готова. Первичный вход: $loginPath"
Write-Host "Тестовая учетная запись: $(Join-Path $RuntimeDirectory 'test-login.txt')"
Write-Host 'Рабочая база создана без демонстрационных записей. Запустите start.cmd.'
