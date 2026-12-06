$ErrorActionPreference = 'Stop'
$ProjectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$RuntimeDirectory = Join-Path $ProjectRoot 'runtime'
$BackendDirectory = Join-Path $ProjectRoot 'toir-prof-backend'
$WebDirectory = Join-Path $ProjectRoot 'web'
$SettingsPath = Join-Path $RuntimeDirectory 'config.json'
$StatePath = Join-Path $RuntimeDirectory 'processes.json'
function Read-Settings {
    if (-not (Test-Path -LiteralPath $SettingsPath)) { throw 'Сначала запустите setup.cmd.' }
    Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json
}
function New-Secret([int]$Bytes=24) {
    $random = New-Object byte[] $Bytes
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($random) } finally { $generator.Dispose() }
    -join ($random | ForEach-Object { $_.ToString('x2') })
}
function Load-ServerEnvironment {
    foreach ($line in (Get-Content -LiteralPath (Join-Path $RuntimeDirectory '.env'))) {
        if ($line -match '^([A-Z_]+)=(.*)$') { [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process') }
    }
}
function Assert-FreePort([int]$Port) {
    $listener=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,$Port)
    try{$listener.Start()}catch{throw "Порт $Port занят. Чужие процессы не останавливаются."}finally{$listener.Stop()}
}
function Invoke-Checked([string]$Executable,[string[]]$Arguments) {
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Ошибка выполнения $([IO.Path]::GetFileName($Executable)), код $LASTEXITCODE" }
}
function Quote-ProcessArgument([string]$Argument) { '"' + $Argument.Replace('"','\"') + '"' }
function Start-OwnedProcess([string]$Executable,[string[]]$Arguments,[string]$Directory,[string]$LogName) {
    $process = Start-Process -FilePath $Executable -ArgumentList (($Arguments | ForEach-Object { Quote-ProcessArgument $_ }) -join ' ') -WorkingDirectory $Directory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $RuntimeDirectory "$LogName.out.log") -RedirectStandardError (Join-Path $RuntimeDirectory "$LogName.err.log") -PassThru
    @{ id=$process.Id; startedAt=$process.StartTime.ToUniversalTime().ToString('o') }
}
function Test-OwnedProcess($Record,[string]$Kind) {
    if (-not $Record -or -not $Record.id) { return $false }
    $process=Get-CimInstance Win32_Process -Filter "ProcessId=$($Record.id)" -ErrorAction SilentlyContinue
    if (-not $process -or -not $process.CommandLine) { return $false }
    $normal=$process.CommandLine.Replace('/','\')
    if ($normal.IndexOf($ProjectRoot,[StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
    if ($Kind -eq 'api' -and $normal -notmatch 'uvicorn') { return $false }
    if ($Kind -eq 'web' -and $normal -notmatch 'vite|serve\.mjs') { return $false }
    $expected=[DateTime]::Parse($Record.startedAt).ToUniversalTime()
    [Math]::Abs(($process.CreationDate.ToUniversalTime()-$expected).TotalSeconds) -lt 3
}
function Stop-OwnedProcess($Record,[string]$Kind) {
    if (Test-OwnedProcess $Record $Kind) {
        # Only the recorded process tree is targeted after checking root, command and start time.
        & taskkill.exe /PID $Record.id /T /F 2>$null | Out-Null
    } elseif ($Record -and (Get-Process -Id $Record.id -ErrorAction SilentlyContinue)) {
        Write-Warning "PID $($Record.id) не принадлежит этому проекту; оставлен работающим."
    }
}
function Wait-Http([string]$Url,[int]$Seconds=120) {
    $deadline=[DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        try {
            $request=[Net.HttpWebRequest]::Create($Url);$request.Proxy=$null;$request.Timeout=2000
            $response=$request.GetResponse()
            try{if([int]$response.StatusCode -eq 200){return}}finally{$response.Close()}
        } catch {}
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Нет ответа $Url. Логи: $RuntimeDirectory"
}
function Start-Database($Settings) {
    $pgData=Join-Path $RuntimeDirectory 'postgres\pgdata'
    & (Join-Path $Settings.pgBin 'pg_ctl.exe') -D $pgData status 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { return }
    Assert-FreePort $Settings.databasePort
    $ctlArguments=@('-D',$pgData,'-l',(Join-Path $RuntimeDirectory 'postgres.log'),'-w','-t','45','-o',"-p $($Settings.databasePort) -h 127.0.0.1",'start')
    $controller=Start-Process -FilePath (Join-Path $Settings.pgBin 'pg_ctl.exe') -ArgumentList (($ctlArguments | ForEach-Object { Quote-ProcessArgument $_ }) -join ' ') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $RuntimeDirectory 'pg-start.out.log') -RedirectStandardError (Join-Path $RuntimeDirectory 'pg-start.err.log') -PassThru
    if(-not $controller.WaitForExit(60000)){throw 'Тайм-аут запуска PostgreSQL. Смотрите runtime/pg-start.err.log.'}
    if($controller.ExitCode -ne 0){throw 'Не удалось запустить PostgreSQL. Смотрите runtime/pg-start.err.log.'}
}
