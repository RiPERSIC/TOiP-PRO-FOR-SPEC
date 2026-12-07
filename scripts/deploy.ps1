#Requires -Version 5.1
<#
.SYNOPSIS
    Собирает переносимый deploy-артефакт ТОиР-Проф.

.DESCRIPTION
    Проверяет окружение, при необходимости запускает тесты, собирает web-клиент,
    копирует backend, production-сборку web, SQL-схему/сиды, скрипты и README
    в TargetDir. Секреты, .env, runtime/, node_modules, .venv, дампы БД и логи
    не копируются.

.PARAMETER TargetDir
    Каталог результата. По умолчанию artifacts\deploy относительно корня проекта.

.PARAMETER ApiPort
    Порт API, который будет встроен в production-сборку web как
    http://localhost:<port>/api/v1. По умолчанию 8000.

.PARAMETER SkipWebBuild
    Не собирать web заново, использовать существующий web\dist.

.PARAMETER SkipTests
    Не запускать тесты backend и web.

.PARAMETER Zip
    Дополнительно упаковать результат в zip рядом с TargetDir.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\deploy.ps1

.EXAMPLE
    .\scripts\deploy.ps1 -TargetDir artifacts\deploy -ApiPort 8000 -Zip
#>
[CmdletBinding()]
param(
    [string]$TargetDir = '',
    [ValidateRange(1, 65535)]
    [int]$ApiPort = 8000,
    [switch]$SkipWebBuild,
    [switch]$SkipTests,
    [switch]$Zip
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Backend = Join-Path $Root 'toir-prof-backend'
$Web = Join-Path $Root 'web'
$Database = Join-Path $Root 'database'
$Artifacts = Join-Path $Root 'artifacts'

if ([string]::IsNullOrWhiteSpace($TargetDir)) {
    $TargetDir = Join-Path $Artifacts 'deploy'
} elseif (-not [System.IO.Path]::IsPathRooted($TargetDir)) {
    $TargetDir = Join-Path $Root $TargetDir
}
$TargetDir = [System.IO.Path]::GetFullPath($TargetDir).TrimEnd('\', '/')
$RootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd('\', '/')

function Test-UnderPath {
    param([string]$Path, [string]$Parent)
    $p = [System.IO.Path]::GetFullPath($Path).TrimEnd('\', '/')
    $q = [System.IO.Path]::GetFullPath($Parent).TrimEnd('\', '/')
    if ($p.Equals($q, [System.StringComparison]::OrdinalIgnoreCase)) { return $true }
    $prefix = $q + [System.IO.Path]::DirectorySeparatorChar
    return $p.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)
}

function Copy-Filtered {
    param(
        [string]$Source,
        [string]$Destination,
        [string[]]$ExcludeDirs = @(),
        [string[]]$ExcludeFiles = @()
    )
    if (-not (Test-Path -LiteralPath $Source)) {
        Write-Warning "Источник не найден, пропуск: $Source"
        return
    }
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    $arguments = @(
        $Source, $Destination,
        '/E', '/COPY:DAT', '/DCOPY:T',
        '/R:1', '/W:1',
        '/NFL', '/NDL', '/NJH', '/NJS', '/NP'
    )
    if ($ExcludeDirs.Count -gt 0) {
        $arguments += '/XD'
        $arguments += $ExcludeDirs
    }
    if ($ExcludeFiles.Count -gt 0) {
        $arguments += '/XF'
        $arguments += $ExcludeFiles
    }
    & robocopy.exe @arguments | Out-Null
    $code = $LASTEXITCODE
    if ($code -ge 8) {
        throw "robocopy завершился с кодом $code ($Source -> $Destination)."
    }
}

function Invoke-BackendTests {
    $python = Join-Path $Backend '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        Write-Warning 'Python venv не найден: тесты backend пропущены. Запустите setup.cmd.'
        return
    }

    $testUrl = $env:TEST_DATABASE_URL
    $usingDefault = $false
    if ([string]::IsNullOrWhiteSpace($testUrl)) {
        $testUrl = 'postgresql://toir:toir-local@127.0.0.1:55432/toir_test'
        $env:TEST_DATABASE_URL = $testUrl
        $usingDefault = $true
    }
    if ($testUrl -notmatch 'toir_test') {
        Write-Warning 'TEST_DATABASE_URL не содержит toir_test: тесты backend пропущены из осторожности.'
        return
    }
    if ($usingDefault -and (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue)) {
        $listener = Get-NetTCPConnection -LocalPort 55432 -State Listen -ErrorAction SilentlyContinue |
            Select-Object -First 1
        if (-not $listener) {
            Write-Warning 'PostgreSQL на 127.0.0.1:55432 не запущен: тесты backend пропущены.'
            return
        }
    }

    Write-Host '== Тесты backend ==' -ForegroundColor Cyan
    Push-Location $Backend
    try {
        & $python -m pytest --tb=short
        if ($LASTEXITCODE -ne 0) {
            throw 'Тесты backend завершились ошибкой.'
        }
    } finally {
        Pop-Location
    }
}

function Invoke-WebTests {
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) {
        Write-Warning 'npm.cmd не найден: тесты web пропущены.'
        return
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Web 'node_modules'))) {
        Write-Warning 'web\node_modules не найден: тесты web пропущены. Выполните npm install в web.'
        return
    }

    Write-Host '== Тесты web ==' -ForegroundColor Cyan
    Push-Location $Web
    try {
        & npm.cmd test
        if ($LASTEXITCODE -ne 0) {
            throw 'Тесты web завершились ошибкой.'
        }
    } finally {
        Pop-Location
    }
}

function Invoke-WebBuild {
    if (-not (Test-Path -LiteralPath (Join-Path $Web 'package.json'))) {
        Write-Warning 'web\package.json не найден: сборка web пропущена.'
        return
    }
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) {
        Write-Warning 'npm.cmd не найден: сборка web пропущена, будет использован существующий web\dist.'
        return
    }
    if (-not (Test-Path -LiteralPath (Join-Path $Web 'node_modules'))) {
        Write-Warning 'web\node_modules не найден: сборка web пропущена, будет использован существующий web\dist.'
        return
    }

    Write-Host "== Сборка web (API http://localhost:$ApiPort/api/v1) ==" -ForegroundColor Cyan
    $oldMock = $env:VITE_USE_MOCK
    $oldApi = $env:VITE_API_URL
    try {
        $env:VITE_USE_MOCK = 'false'
        $env:VITE_API_URL = "http://localhost:$ApiPort/api/v1"
        Push-Location $Web
        try {
            & npm.cmd run build
            if ($LASTEXITCODE -ne 0) {
                throw 'Сборка web завершилась ошибкой.'
            }
        } finally {
            Pop-Location
        }
    } finally {
        $env:VITE_USE_MOCK = $oldMock
        $env:VITE_API_URL = $oldApi
    }
}

Write-Host '== Проверка параметров ==' -ForegroundColor Cyan

if ($TargetDir.Equals($RootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'TargetDir не должен совпадать с корнем проекта.'
}
if (Test-UnderPath -Path $RootFull -Parent $TargetDir) {
    throw 'TargetDir не должен быть родительским каталогом проекта.'
}
if ($TargetDir.Equals([System.IO.Path]::GetPathRoot($TargetDir).TrimEnd('\', '/'), [System.StringComparison]::OrdinalIgnoreCase)) {
    throw 'TargetDir не должен быть корнем диска.'
}
foreach ($protected in @($Backend, $Web, $Database, (Join-Path $Root 'scripts'), (Join-Path $Root 'docs'), (Join-Path $Root 'runtime'))) {
    if (Test-UnderPath -Path $TargetDir -Parent $protected) {
        throw "TargetDir не должен находиться внутри $protected."
    }
}

Write-Host "  Проект:  $RootFull"
Write-Host "  Цель:    $TargetDir"
Write-Host "  API:     http://localhost:$ApiPort/api/v1"

if (-not $SkipTests) {
    Invoke-BackendTests
    Invoke-WebTests
} else {
    Write-Host '== Тесты пропущены (-SkipTests) ==' -ForegroundColor Yellow
}

if (-not $SkipWebBuild) {
    Invoke-WebBuild
} else {
    Write-Host '== Сборка web пропущена (-SkipWebBuild) ==' -ForegroundColor Yellow
}

Write-Host '== Подготовка каталога ==' -ForegroundColor Cyan
$marker = Join-Path $TargetDir '.toir-deploy'
if (Test-Path -LiteralPath $TargetDir) {
    $existing = @(Get-ChildItem -LiteralPath $TargetDir -Force -ErrorAction SilentlyContinue)
    if ($existing.Count -gt 0 -and -not (Test-Path -LiteralPath $marker)) {
        throw "Каталог $TargetDir не пуст и не помечен как deploy-каталог. Укажите пустой каталог или удалите его вручную."
    }
} else {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

# Удаляем только те каталоги и файлы, которыми управляет этот скрипт.
$managedDirs = @('toir-prof-backend', 'web', 'database', 'scripts', 'windows', 'android', 'desktop-csharp', 'toir-prof-csharp', 'backend-csharp')
foreach ($name in $managedDirs) {
    $path = Join-Path $TargetDir $name
    if (Test-Path -LiteralPath $path) {
        Remove-Item -LiteralPath $path -Recurse -Force
    }
}
$managedFiles = @('README.md', 'DEPLOY-INFO.txt', 'start.cmd', 'stop.cmd', 'setup.cmd', 'status.cmd')
foreach ($name in $managedFiles) {
    $path = Join-Path $TargetDir $name
    if (Test-Path -LiteralPath $path) {
        Remove-Item -LiteralPath $path -Force
    }
}

Write-Host '== Копирование backend ==' -ForegroundColor Cyan
Copy-Filtered -Source $Backend -Destination (Join-Path $TargetDir 'toir-prof-backend') `
    -ExcludeDirs @('.venv', '.local', '__pycache__', '.pytest_cache', '.git', '.github') `
    -ExcludeFiles @('.env', '.env.*', '*.local', '*.pyc', '*.log', 'test-results.xml')
$backendEnvExample = Join-Path $Backend '.env.example'
if (Test-Path -LiteralPath $backendEnvExample) {
    Copy-Item -LiteralPath $backendEnvExample -Destination (Join-Path $TargetDir 'toir-prof-backend\.env.example') -Force
}

Write-Host '== Копирование web ==' -ForegroundColor Cyan
$dist = Join-Path $Web 'dist'
if (Test-Path -LiteralPath $dist) {
    Copy-Filtered -Source $dist -Destination (Join-Path $TargetDir 'web')
} else {
    Write-Warning 'web\dist не найден: production-сборка web не попадёт в артефакт.'
}

Write-Host '== Копирование database ==' -ForegroundColor Cyan
$dbDest = Join-Path $TargetDir 'database'
New-Item -ItemType Directory -Path $dbDest -Force | Out-Null
Copy-Filtered -Source (Join-Path $Database 'sql') -Destination (Join-Path $dbDest 'sql')
foreach ($name in @('row-counts.csv', 'tables.txt', 'version.txt')) {
    $source = Join-Path $Database $name
    if (Test-Path -LiteralPath $source) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $dbDest $name) -Force
    } else {
        Write-Warning "Не найден database\$name, пропуск."
    }
}
$dbReadme = @'
# База данных (deploy)

В артефакт включены только SQL-исходники: `schema.sql`, `seed.sql`,
`functions.sql`, `triggers.sql`, `procedures.sql`.

Дампы `toir.dump`, `toir_full.sql`, `toir_schema.sql`, `toir_data.sql`
намеренно не включены: deploy-артефакт не должен содержать копию рабочей БД.

Восстановление в пустую базу PostgreSQL 17 (укажите путь к своему `pgsql\bin`):

```powershell
$bin = 'C:\path\to\pgsql\bin'
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir -v ON_ERROR_STOP=1 -f .\sql\schema.sql
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir -v ON_ERROR_STOP=1 -f .\sql\functions.sql
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir -v ON_ERROR_STOP=1 -f .\sql\triggers.sql
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir -v ON_ERROR_STOP=1 -f .\sql\procedures.sql
& "$bin\psql.exe" -h 127.0.0.1 -p 55432 -U toir -d toir -v ON_ERROR_STOP=1 -f .\sql\seed.sql
```

Проверка количества строк: `row-counts.csv`. Версия сервера: `version.txt`.
'@
Set-Content -LiteralPath (Join-Path $dbDest 'README.md') -Value $dbReadme -Encoding utf8

Write-Host '== Копирование scripts и README ==' -ForegroundColor Cyan
Copy-Filtered -Source (Join-Path $Root 'scripts') -Destination (Join-Path $TargetDir 'scripts') `
    -ExcludeFiles @('*.log')
foreach ($name in @('start.cmd', 'stop.cmd', 'setup.cmd', 'status.cmd')) {
    $source = Join-Path $Root $name
    if (Test-Path -LiteralPath $source) {
        Copy-Item -LiteralPath $source -Destination (Join-Path $TargetDir $name) -Force
    } else {
        Write-Warning "Не найден $name, пропуск."
    }
}
$rootReadme = Join-Path $Root 'README.md'
if (Test-Path -LiteralPath $rootReadme) {
    Copy-Item -LiteralPath $rootReadme -Destination (Join-Path $TargetDir 'README.md') -Force
} else {
    Write-Warning 'README.md не найден, пропуск.'
}

Write-Host '== Дополнительные клиенты ==' -ForegroundColor Cyan
$optional = @(
    @{ Name = 'windows';        Dirs = @('.git', 'node_modules', 'target'); Files = @('*.log') },
    @{ Name = 'android';        Dirs = @('.git', '.gradle', '.idea', 'build'); Files = @('local.properties', '*.log') },
    @{ Name = 'desktop-csharp'; Dirs = @('.git', 'node_modules', 'bin', 'obj', 'TestResults', '.vs'); Files = @('*.log', '*.user') },
    @{ Name = 'toir-prof-csharp'; Dirs = @('.git', 'bin', 'obj', 'TestResults', '.vs'); Files = @('*.log', '*.user') },
    @{ Name = 'backend-csharp'; Dirs = @('.git', 'node_modules', 'bin', 'obj'); Files = @('*.log') }
)
$optionalFound = @()
foreach ($item in $optional) {
    $source = Join-Path $Root $item.Name
    if (Test-Path -LiteralPath $source) {
        Copy-Filtered -Source $source -Destination (Join-Path $TargetDir $item.Name) `
            -ExcludeDirs $item.Dirs -ExcludeFiles $item.Files
        $optionalFound += $item.Name
    }
}
if ($optionalFound.Count -eq 0) {
    Write-Host '  Каталоги windows/, android/, desktop-csharp/, toir-prof-csharp/ не найдены — пропуск.'
} else {
    Write-Host ("  Скопированы: " + ($optionalFound -join ', '))
}

$commit = ''
if (Get-Command git.exe -ErrorAction SilentlyContinue) {
    try {
        $commit = (& git.exe -C $Root rev-parse --short HEAD 2>$null | Out-String).Trim()
    } catch {
        $commit = ''
    }
}
$info = @(
    'ТОиР-Проф — deploy-артефакт',
    "Создан: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')",
    "Источник: $RootFull",
    "Коммит: $commit",
    "API-порт в сборке web: $ApiPort",
    '',
    'Содержимое:',
    '  toir-prof-backend/  исходники FastAPI, SQL, тесты, docs (без .venv/.env/.local)',
    '  web/                production-сборка Vite',
    '  database/           SQL-схема, сиды, функции, триггеры, процедуры',
    '  scripts/            bootstrap/start/status/stop/deploy',
    '  README.md           корневая инструкция',
    '',
    'Опционально (если каталоги есть в источнике):',
    '  windows/            Rust/egui клиент мастера',
    '  android/            Kotlin-клиент бригады',
    '  desktop-csharp/     Avalonia-десктоп (нужен .NET 10)',
    '  toir-prof-csharp/   C# backend (нужен .NET 10 и отдельная БД toir_csharp)',
    '',
    'Не включены: runtime/, .env, .venv, node_modules, дампы БД, логи, секреты.',
    'Полная документация (docs/) остаётся в исходном репозитории.',
    'Это снимок для передачи, а не установщик: backend требует Python-окружения и PostgreSQL,',
    'web/ — статическая сборка. Для локального стенда запускайте start.cmd из исходного репозитория.',
    'C# API: start.cmd -WithCSharp; десктоп: start.cmd -WithCSharp -Desktop.'
)
Set-Content -LiteralPath (Join-Path $TargetDir 'DEPLOY-INFO.txt') -Value $info -Encoding utf8
Set-Content -LiteralPath $marker -Value 'managed by scripts/deploy.ps1' -Encoding ascii

if ($Zip) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $parent = Split-Path -Parent $TargetDir
    $leaf = Split-Path -Leaf $TargetDir
    $zipPath = Join-Path $parent ("{0}-{1}.zip" -f $leaf, $stamp)
    if (Test-Path -LiteralPath $zipPath) {
        Remove-Item -LiteralPath $zipPath -Force
    }
    Compress-Archive -Path (Join-Path $TargetDir '*') -DestinationPath $zipPath -CompressionLevel Optimal
    Write-Host "ZIP: $zipPath" -ForegroundColor Green
}

Write-Host ''
Write-Host 'Deploy-артефакт готов.' -ForegroundColor Green
Write-Host "  Каталог: $TargetDir"
Write-Host "  Web API: http://localhost:$ApiPort/api/v1"
if ($Zip) {
    Write-Host "  Архив:   $zipPath"
}
