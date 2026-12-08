. (Join-Path $PSScriptRoot 'common.ps1')
$settings = Read-Settings
if (Test-Path -LiteralPath $StatePath) {
    $state = Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    if ($state.root -and $state.root -ne $ProjectRoot) { throw 'State-файл относится к другой папке. Процессы не остановлены.' }
    # Старые state-файлы хранили PID числами и два web-процесса (mock/real).
    Stop-OwnedProcess (ConvertTo-ProcessRecord $state.csharp) 'csharp'
    Stop-OwnedProcess (ConvertTo-ProcessRecord $state.web) 'web'
    Stop-OwnedProcess (ConvertTo-ProcessRecord $state.webMock) 'web'
    Stop-OwnedProcess (ConvertTo-ProcessRecord $state.webReal) 'web'
    Stop-OwnedProcess (ConvertTo-ProcessRecord $state.api) 'api'
    Remove-Item -LiteralPath $StatePath
}
$pgData = Join-Path $RuntimeDirectory 'postgres\pgdata'
$pgDataFull = [IO.Path]::GetFullPath($pgData)
# PostgreSQL may be started with a path relative to the project root (start.cmd does this).
$pgDataRelative = 'runtime\postgres\pgdata'
# pg_ctl receives the exact project-local data directory, never a service or a port owner.
& (Join-Path $settings.pgBin 'pg_ctl.exe') -D $pgData status 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) {
    $pgProcessId = [int](Get-Content -LiteralPath (Join-Path $pgData 'postmaster.pid') -TotalCount 1)
    $pgProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$pgProcessId" -ErrorAction SilentlyContinue
    $owned = $false
    if ($pgProcess -and $pgProcess.CommandLine) {
        $commandLine = $pgProcess.CommandLine.Replace('/', '\')
        $owned = $commandLine.IndexOf($pgDataFull, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
            $commandLine.IndexOf($pgDataRelative, [StringComparison]::OrdinalIgnoreCase) -ge 0
    }
    if (-not $owned -and $pgProcess -and $pgProcess.Name -eq 'postgres.exe') {
        # PostgreSQL uses a restricted Windows token which can hide CommandLine from CIM.
        # Match its saved command AND actual PID creation time, preventing PID-reuse kills.
        $savedCommand = [IO.File]::ReadAllText((Join-Path $pgData 'postmaster.opts')).Replace('/', '\')
        $pidLines = Get-Content -LiteralPath (Join-Path $pgData 'postmaster.pid')
        $serverStart = ([DateTime]'1970-01-01T00:00:00Z').ToUniversalTime().AddSeconds([long]$pidLines[2])
        $pathMatches = $savedCommand.IndexOf($pgDataFull, [StringComparison]::OrdinalIgnoreCase) -ge 0 -or
            $savedCommand.IndexOf($pgDataRelative, [StringComparison]::OrdinalIgnoreCase) -ge 0
        $owned = $pathMatches -and [Math]::Abs(($pgProcess.CreationDate.ToUniversalTime() - $serverStart).TotalSeconds) -lt 5
    }
    if ($owned) {
        Invoke-Checked (Join-Path $settings.pgBin 'pg_ctl.exe') @('-D', $pgData, '-m', 'fast', '-w', 'stop')
    } else {
        throw 'PID PostgreSQL не подтверждён как процесс этой папки; остановка отменена.'
    }
}
Write-Host 'Процессы этого проекта остановлены. Данные сохранены.'
