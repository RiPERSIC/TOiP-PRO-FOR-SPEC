# Portable local PostgreSQL 17 for Windows (no Docker, no admin rights).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\dev-db.ps1 init|start|stop|status|restart
param(
    [ValidateSet('init', 'start', 'stop', 'status', 'restart')]
    [string]$Action = 'start',
    # ASCII-only path: PostgreSQL on Windows can fail with a non-ASCII data directory.
    # By default uses the portable cluster shipped in ..\runtime\postgres.
    [string]$PgRoot = ''
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (-not $PgRoot) {
    $PgRoot = (Resolve-Path -LiteralPath (Join-Path (Split-Path -Parent $PSScriptRoot) '..\runtime\postgres')).Path
}

$PgBin = Join-Path $PgRoot 'pgsql\bin'
$PgData = Join-Path $PgRoot 'pgdata'
$PgLog = Join-Path $PgRoot 'postgres.log'
$Port = 55432
$SuperUser = 'postgres'
$AppUser = 'toir'
$AppPassword = 'toir-local'
$Databases = @('toir', 'toir_test')

if (-not (Test-Path -LiteralPath (Join-Path $PgBin 'pg_ctl.exe'))) {
    throw "PostgreSQL binaries not found in $PgBin. See docs/LOCAL-WINDOWS.md for the download/extract step."
}

function Test-Alive {
    & (Join-Path $PgBin 'pg_isready.exe') -h 127.0.0.1 -p $Port -U $SuperUser -d postgres -q 2>$null
    return ($LASTEXITCODE -eq 0)
}

function Invoke-Psql([string]$Database, [string]$Sql) {
    $output = & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $SuperUser -d $Database -v ON_ERROR_STOP=1 -q -c $Sql 2>&1
    if ($LASTEXITCODE -ne 0) { throw "psql failed: $Sql`n$output" }
}

function Get-PsqlScalar([string]$Sql) {
    $output = & (Join-Path $PgBin 'psql.exe') -h 127.0.0.1 -p $Port -U $SuperUser -d postgres -tAc $Sql 2>&1
    if ($LASTEXITCODE -ne 0) { throw "psql query failed: $Sql`n$output" }
    return (($output | Out-String).Trim())
}

function Initialize-Cluster {
    if (Test-Path -LiteralPath (Join-Path $PgData 'PG_VERSION')) {
        Write-Host "Cluster already initialized: $PgData"
        return
    }
    Write-Host "Initializing UTF-8 PostgreSQL cluster in $PgData"
    & (Join-Path $PgBin 'initdb.exe') -D $PgData -U $SuperUser -A trust -E UTF8 --locale=C
    if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
}

function Start-Cluster {
    if (-not (Test-Path -LiteralPath (Join-Path $PgData 'PG_VERSION'))) { Initialize-Cluster }
    if (Test-Alive) {
        Write-Host "PostgreSQL already listening on 127.0.0.1:$Port"
        return
    }
    Write-Host "Starting PostgreSQL on 127.0.0.1:$Port"
    & (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -l $PgLog -w -t 60 -o "-p $Port -c listen_addresses=127.0.0.1" start
    if ($LASTEXITCODE -ne 0) { throw "pg_ctl start failed. See $PgLog" }
}

function Ensure-RoleAndDatabases {
    $roleExists = Get-PsqlScalar "SELECT 1 FROM pg_roles WHERE rolname='$AppUser'"
    if ($roleExists -ne '1') {
        Invoke-Psql 'postgres' "CREATE ROLE $AppUser LOGIN PASSWORD '$AppPassword'"
    } else {
        Invoke-Psql 'postgres' "ALTER ROLE $AppUser WITH LOGIN PASSWORD '$AppPassword'"
    }
    foreach ($db in $Databases) {
        $dbExists = Get-PsqlScalar "SELECT 1 FROM pg_database WHERE datname='$db'"
        if ($dbExists -ne '1') {
            & (Join-Path $PgBin 'createdb.exe') -h 127.0.0.1 -p $Port -U $SuperUser -O $AppUser -E UTF8 $db
            if ($LASTEXITCODE -ne 0) { throw "createdb $db failed" }
            Write-Host "Created database $db (owner $AppUser)"
        }
    }
}

switch ($Action) {
    'init' {
        Initialize-Cluster
        Start-Cluster
        Ensure-RoleAndDatabases
        Write-Host "Ready: postgresql://${AppUser}:${AppPassword}@localhost:$Port/toir"
    }
    'start' {
        Start-Cluster
        Ensure-RoleAndDatabases
        Write-Host "PostgreSQL is running on 127.0.0.1:$Port (data: $PgData)"
    }
    'stop' {
        if (Test-Alive) {
            & (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -m fast -w stop
            if ($LASTEXITCODE -ne 0) { throw 'pg_ctl stop failed' }
        } else {
            Write-Host 'PostgreSQL is not running.'
        }
    }
    'status' {
        if (Test-Alive) {
            Write-Host "PostgreSQL is running on 127.0.0.1:$Port"
        } else {
            Write-Host 'PostgreSQL is not running.'
        }
    }
    'restart' {
        if (Test-Alive) { & (Join-Path $PgBin 'pg_ctl.exe') -D $PgData -m fast -w stop }
        Start-Cluster
        Ensure-RoleAndDatabases
    }
}
