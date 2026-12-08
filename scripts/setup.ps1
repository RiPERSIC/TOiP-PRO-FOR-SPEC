param([int]$DatabasePort=55432,[int]$ApiPort=5188,[int]$WebPort=5173,[switch]$SkipWebDependencies)
. (Join-Path $PSScriptRoot 'common.ps1')
New-Item -ItemType Directory -Path $RuntimeDirectory -Force | Out-Null
if (Test-Path -LiteralPath $SettingsPath) {
    try {
        $existing = Read-Settings
        $DatabasePort = $existing.databasePort
        $WebPort = $existing.webPort
    } catch {}
}
$dotnet = Assert-DotNetSdk
$node = Find-NodeExecutable
if (-not $node) { throw 'Установите Node.js 20 или новее и добавьте node.exe в PATH.' }

Write-Host '== PostgreSQL ==' -ForegroundColor Cyan
$pgBin = Find-PostgresBin
if (-not $pgBin) {
    Write-Host 'PostgreSQL 17 не найден — скачивается портативная версия.'
    $pgBin = Install-PortablePostgres
}

$envPath = Join-Path $RuntimeDirectory '.env'
$envValues = @{}
if (Test-Path -LiteralPath $envPath) {
    foreach ($line in Get-Content -LiteralPath $envPath) {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') { $envValues[$Matches[1]] = $Matches[2].Trim() }
    }
}
$databaseUrl = $envValues['DATABASE_URL']
if ($databaseUrl -match '^postgres(ql)?://') {
    $databaseUri = [Uri]$databaseUrl
    $databaseUrl = "postgresql://$($databaseUri.UserInfo)@$($databaseUri.Host):$DatabasePort/toir_csharp"
} else {
    $databaseUrl = "postgresql://toir_app:$(New-Secret)@127.0.0.1:$DatabasePort/toir_csharp"
}
if (-not $envValues['JWT_SECRET'] -or $envValues['JWT_SECRET'].Length -lt 32) { $envValues['JWT_SECRET'] = New-Secret 32 }
if (-not $envValues['CORS_ORIGINS']) { $envValues['CORS_ORIGINS'] = "http://localhost:$WebPort,http://127.0.0.1:$WebPort" }
if (-not $envValues['RATE_LIMIT']) { $envValues['RATE_LIMIT'] = '100' }
if (-not $envValues['LOGIN_RATE_LIMIT']) { $envValues['LOGIN_RATE_LIMIT'] = '10' }
@(
    "DATABASE_URL=$databaseUrl",
    "JWT_SECRET=$($envValues['JWT_SECRET'])",
    "CORS_ORIGINS=$($envValues['CORS_ORIGINS'])",
    "RATE_LIMIT=$($envValues['RATE_LIMIT'])",
    "LOGIN_RATE_LIMIT=$($envValues['LOGIN_RATE_LIMIT'])"
) | Set-Content -LiteralPath $envPath -Encoding utf8
Load-ServerEnvironment

$superPasswordFile = Join-Path $RuntimeDirectory 'pg-super.password'
if (-not (Test-Path -LiteralPath $superPasswordFile)) { New-Secret | Set-Content -LiteralPath $superPasswordFile -Encoding ascii }
$pgData = Join-Path $RuntimeDirectory 'postgres\pgdata'
if (-not (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
    Assert-FreePort $DatabasePort
    New-Item -ItemType Directory -Path (Split-Path $pgData -Parent) -Force | Out-Null
    Invoke-Checked (Join-Path $pgBin 'initdb.exe') @('-D', $pgData, '-U', 'toir_setup', '-A', 'scram-sha-256', "--pwfile=$superPasswordFile", '--encoding=UTF8', '--locale=C')
}
$dbSettings = @{ pgBin = $pgBin; databasePort = $DatabasePort }
Start-Database $dbSettings

$appUri = [Uri]$env:DATABASE_URL
$appUserInfo = $appUri.UserInfo.Split(':', 2)
$appPassword = if ($appUserInfo.Count -gt 1) { [Uri]::UnescapeDataString($appUserInfo[1]) } else { '' }
Initialize-CSharpRole $dbSettings $appPassword
$csharpTarget = Get-CSharpConnection 'toir_csharp'
Initialize-CSharpDatabase $dbSettings $csharpTarget
$testTarget = Get-CSharpConnection 'toir_test_csharp'
Initialize-CSharpDatabase $dbSettings $testTarget

Write-Host '== Веб-зависимости ==' -ForegroundColor Cyan
$vite = Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'
if (-not (Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')) -and -not (Test-Path -LiteralPath $vite) -and -not $SkipWebDependencies) {
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) { throw 'Для установки web нужен npm (входит в Node.js).' }
    Invoke-Checked $npm.Source @('ci', '--prefix', $WebDirectory)
}

Write-Host '== Схема и демо-данные C# API ==' -ForegroundColor Cyan
$apiProject = Join-Path $BackendDirectory 'src\Toir.Api\Toir.Api.csproj'
$previousDatabaseUrl = $env:DATABASE_URL
$env:DATABASE_URL = $csharpTarget.ConnectionString
try {
    Invoke-Checked $dotnet @('run', '--project', $apiProject, '-c', 'Release', '--no-launch-profile', '--', '--migrate')
    Invoke-Checked $dotnet @('run', '--project', $apiProject, '-c', 'Release', '--no-build', '--no-launch-profile', '--', '--seed')
} finally {
    $env:DATABASE_URL = $previousDatabaseUrl
}

$settings = @{
    pgBin = (Get-StoredPath $pgBin)
    node = (Get-StoredPath $node)
    dotnet = (Get-StoredPath $dotnet)
    databasePort = $DatabasePort
    apiPort = $ApiPort
    webPort = $WebPort
}
$settings | ConvertTo-Json | Set-Content -LiteralPath $SettingsPath -Encoding utf8

Write-Host ''
Write-Host 'Установка готова. Запуск: start.cmd' -ForegroundColor Green
Write-Host 'Демо-вход: admin@toir-prof.ru / toir2027'
Write-Host 'Сайт: http://localhost:5173, API: http://127.0.0.1:5188/api/v1'
