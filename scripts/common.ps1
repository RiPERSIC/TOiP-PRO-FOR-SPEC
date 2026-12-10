$ErrorActionPreference = 'Stop'
$ProjectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$RuntimeDirectory = Join-Path $ProjectRoot 'runtime'
$BackendDirectory = Join-Path $ProjectRoot 'backend'
$DesktopDirectory = Join-Path $ProjectRoot 'desktop'
$WebDirectory = Join-Path $ProjectRoot 'web'
$AndroidDirectory = Join-Path $ProjectRoot 'android'
$DistDirectory = Join-Path $ProjectRoot 'dist'
$SettingsPath = Join-Path $RuntimeDirectory 'config.json'
$StatePath = Join-Path $RuntimeDirectory 'processes.json'

function Resolve-ProjectPath([string]$Path) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return $Path }
    if ([IO.Path]::IsPathRooted($Path)) { return [IO.Path]::GetFullPath($Path) }
    return [IO.Path]::GetFullPath((Join-Path $ProjectRoot $Path))
}
function Get-StoredPath([string]$Path) {
    $full = [IO.Path]::GetFullPath($Path)
    $prefix = $ProjectRoot.TrimEnd('\') + '\'
    if ($full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
        return $full.Substring($prefix.Length)
    }
    return $full
}
function Get-VersionSortKey([string]$Name) {
    $match = [regex]::Match($Name, '^\d+(\.\d+)*')
    if ($match.Success) {
        $value = $match.Value
        if ($value -notmatch '\.') { $value += '.0' }
        return [version]$value
    }
    return [version]'0.0'
}
function Find-PostgresBin {
    $candidates = New-Object System.Collections.Generic.List[string]
    $candidates.Add((Join-Path $RuntimeDirectory 'postgres\pgsql\bin'))
    $candidates.Add((Join-Path $RuntimeDirectory 'postgres\bin'))
    if ($env:ProgramFiles) {
        $installed = Join-Path $env:ProgramFiles 'PostgreSQL'
        if (Test-Path -LiteralPath $installed) {
            Get-ChildItem -LiteralPath $installed -Directory |
                Sort-Object { Get-VersionSortKey $_.Name } -Descending |
                ForEach-Object { $candidates.Add((Join-Path $_.FullName 'bin')) }
        }
    }
    foreach ($bin in $candidates) {
        if (Test-Path -LiteralPath (Join-Path $bin 'pg_ctl.exe')) { return $bin }
    }
    return $null
}
function Install-PortablePostgres {
    $archive = Join-Path $RuntimeDirectory 'postgresql-17.6-1-windows-x64-binaries.zip'
    $postgresDirectory = Join-Path $RuntimeDirectory 'postgres'
    $target = Join-Path $postgresDirectory 'pgsql'
    $targetBinary = Join-Path $target 'bin\pg_ctl.exe'
    if (Test-Path -LiteralPath $targetBinary) { return (Join-Path $target 'bin') }
    New-Item -ItemType Directory -Path $postgresDirectory -Force | Out-Null
    if (-not (Test-Path -LiteralPath $archive)) {
        $partial = "$archive.partial"
        Remove-Item -LiteralPath $partial -Force -ErrorAction SilentlyContinue
        Write-Host 'Скачивание портативного PostgreSQL 17.6 (около 315 МБ)...'
        $previousProtocol = [Net.ServicePointManager]::SecurityProtocol
        $previousProgress = $ProgressPreference
        try {
            # На старых сборках Windows PowerShell 5.1 по умолчанию включён только TLS 1.0.
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            # Индикатор прогресса замедляет Invoke-WebRequest в PowerShell 5.1 в разы.
            $ProgressPreference = 'SilentlyContinue'
            Invoke-WebRequest -UseBasicParsing -Uri 'https://get.enterprisedb.com/postgresql/postgresql-17.6-1-windows-x64-binaries.zip' -OutFile $partial
        } finally {
            [Net.ServicePointManager]::SecurityProtocol = $previousProtocol
            $ProgressPreference = $previousProgress
        }
        Move-Item -LiteralPath $partial -Destination $archive -Force
    }
    $staging = Join-Path $postgresDirectory ('pgsql.extract-' + [Guid]::NewGuid().ToString('N'))
    try {
        Write-Host 'Распаковка PostgreSQL...'
        Expand-Archive -LiteralPath $archive -DestinationPath $staging -Force
        $extracted = Join-Path $staging 'pgsql'
        if (-not (Test-Path -LiteralPath (Join-Path $extracted 'bin\pg_ctl.exe'))) {
            throw 'Архив PostgreSQL повреждён: не найден pgsql\bin\pg_ctl.exe.'
        }
        if (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target -Recurse -Force }
        Move-Item -LiteralPath $extracted -Destination $target
    } finally {
        Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
    }
    if (-not (Test-Path -LiteralPath $targetBinary)) { throw 'Не удалось распаковать портативный PostgreSQL.' }
    return (Join-Path $target 'bin')
}
function Ensure-PostgresBin {
    $pgBin = Find-PostgresBin
    if ($pgBin) { return $pgBin }
    return Install-PortablePostgres
}
function Find-NodeExecutable {
    $bundled = Join-Path $RuntimeDirectory 'node\node.exe'
    if (Test-Path -LiteralPath $bundled) { return $bundled }
    $command = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    return $null
}
function Test-PostgresDataVersion([string]$PgBin) {
    $versionFile = Join-Path $RuntimeDirectory 'postgres\pgdata\PG_VERSION'
    if (-not $PgBin -or -not (Test-Path -LiteralPath $versionFile)) { return $true }
    $postgres = Join-Path $PgBin 'postgres.exe'
    if (-not (Test-Path -LiteralPath $postgres)) { return $false }
    $dataMajor = ((Get-Content -LiteralPath $versionFile -Raw).Trim().Split('.')[0])
    $serverVersion = (& $postgres --version 2>$null | Out-String)
    if ($serverVersion -notmatch '(\d+)\.') { return $false }
    return ($Matches[1] -eq $dataMajor)
}
function Read-Settings {
    if (-not (Test-Path -LiteralPath $SettingsPath)) { throw 'Сначала запустите setup.cmd.' }
    $settings = Get-Content -LiteralPath $SettingsPath -Raw | ConvertFrom-Json
    $storedPgBin = Resolve-ProjectPath $settings.pgBin
    $storedNode = Resolve-ProjectPath $settings.node
    $storedDotnet = Resolve-ProjectPath $settings.dotnet

    $pgBin = Find-PostgresBin
    if (-not $pgBin -and $storedPgBin -and (Test-Path -LiteralPath (Join-Path $storedPgBin 'pg_ctl.exe'))) { $pgBin = $storedPgBin }

    $node = Find-NodeExecutable
    if (-not $node -and $storedNode -and (Test-Path -LiteralPath $storedNode)) { $node = $storedNode }

    $dotnet = Find-DotnetExecutable
    if (-not $dotnet -and $storedDotnet -and (Test-Path -LiteralPath $storedDotnet)) { $dotnet = $storedDotnet }

    $settings | Add-Member -NotePropertyName pgBin -NotePropertyValue $pgBin -Force
    $settings | Add-Member -NotePropertyName node -NotePropertyValue $node -Force
    $settings | Add-Member -NotePropertyName dotnet -NotePropertyValue $dotnet -Force
    if (-not $settings.webPort) { $settings | Add-Member -NotePropertyName webPort -NotePropertyValue 5173 -Force }
    if (-not $settings.apiPort) { $settings | Add-Member -NotePropertyName apiPort -NotePropertyValue 5188 -Force }
    if (-not $settings.databasePort) { $settings | Add-Member -NotePropertyName databasePort -NotePropertyValue 55432 -Force }
    $settings
}
function Test-ProjectEnvironment($Settings) {
    if (-not $Settings) { return $false }
    if (-not $Settings.dotnet -or -not (Test-Path -LiteralPath $Settings.dotnet)) { return $false }
    $sdk = & $Settings.dotnet --version 2>$null
    if ($LASTEXITCODE -ne 0 -or [version]$sdk -lt [version]'10.0') { return $false }
    if (-not $Settings.pgBin -or -not (Test-Path -LiteralPath (Join-Path $Settings.pgBin 'pg_ctl.exe'))) { return $false }
    if (-not (Test-PostgresDataVersion $Settings.pgBin)) { return $false }
    if (-not $Settings.node -or -not (Test-Path -LiteralPath $Settings.node)) { return $false }
    $webReady = (Test-Path -LiteralPath (Join-Path $WebDirectory 'dist\index.html')) -or
        (Test-Path -LiteralPath (Join-Path $WebDirectory 'node_modules\vite\bin\vite.js'))
    return $webReady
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
function Find-DotnetExecutable {
    $command = Get-Command dotnet -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $default = Join-Path $env:ProgramFiles 'dotnet\dotnet.exe'
    if (Test-Path -LiteralPath $default) { return $default }
    return $null
}
function Assert-DotNetSdk {
    $dotnet = Find-DotnetExecutable
    if (-not $dotnet) { throw 'Установите .NET SDK 10 или новее: https://dotnet.microsoft.com/download' }
    $versions = @(& $dotnet --list-sdks 2>$null | ForEach-Object { ($_ -split ' ')[0] })
    foreach ($version in $versions) {
        try { if ([version]$version -ge [version]'10.0') { return $dotnet } } catch {}
    }
    throw 'Нужен .NET SDK 10 или новее. Установите SDK и повторите setup.cmd.'
}
function Find-Jdk25 {
    $candidates = New-Object System.Collections.Generic.List[string]
    if ($env:JAVA_HOME) { $candidates.Add($env:JAVA_HOME) }
    $candidates.Add((Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'))
    $javaRoot = Join-Path $env:ProgramFiles 'Java'
    if (Test-Path -LiteralPath $javaRoot) {
        Get-ChildItem -LiteralPath $javaRoot -Directory | ForEach-Object { $candidates.Add($_.FullName) }
    }
    foreach ($directory in $candidates) {
        if (-not $directory) { continue }
        $java = Join-Path $directory 'bin\java.exe'
        if (-not (Test-Path -LiteralPath $java)) { continue }
        $previousPreference = $ErrorActionPreference
        try {
            $ErrorActionPreference = 'Continue'
            $version = (& $java -version 2>&1 | Out-String)
        } finally {
            $ErrorActionPreference = $previousPreference
        }
        if ($version -match 'version "25\.') { return $directory }
    }
    return $null
}
function Set-AndroidEnvironment {
    $jdk = Find-Jdk25
    if (-not $jdk) { throw 'Не найден JDK 25. Установите Android Studio или JDK 25 и повторите сборку.' }
    $env:JAVA_HOME = $jdk
    $sdk = $env:ANDROID_HOME
    if (-not $sdk) { $sdk = $env:ANDROID_SDK_ROOT }
    if (-not $sdk) {
        $default = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
        if (Test-Path -LiteralPath $default) { $sdk = $default }
    }
    if (-not $sdk -or -not (Test-Path -LiteralPath $sdk)) { throw 'Android SDK не найден. Установите Android Studio или задайте ANDROID_HOME.' }
    $env:ANDROID_HOME = $sdk
    $env:ANDROID_SDK_ROOT = $sdk
    "sdk.dir=$($sdk.Replace('\', '/'))" | Set-Content -LiteralPath (Join-Path $AndroidDirectory 'local.properties') -Encoding ascii
    return $sdk
}
function Get-CSharpConnection([string]$Database = 'toir_csharp') {
    $urlText = $env:DATABASE_URL
    if (-not $urlText) {
        $envFile = Join-Path $RuntimeDirectory '.env'
        if (Test-Path -LiteralPath $envFile) {
            foreach ($line in (Get-Content -LiteralPath $envFile)) {
                if ($line -match '^DATABASE_URL=(.*)$') { $urlText = $Matches[1] }
            }
        }
    }
    if (-not $urlText -or $urlText -notmatch '^postgres(ql)?://') {
        throw 'Не найден DATABASE_URL. Запустите setup.cmd, чтобы подготовить базу.'
    }
    $uri = [Uri]$urlText
    $userInfo = $uri.UserInfo.Split(':', 2)
    $user = [Uri]::UnescapeDataString($userInfo[0])
    $password = if ($userInfo.Count -gt 1) { [Uri]::UnescapeDataString($userInfo[1]) } else { '' }
    $port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
    @{
        Host = $uri.Host
        Port = $port
        Database = $Database
        Username = $user
        Password = $password
        ConnectionString = "Host=$($uri.Host);Port=$port;Database=$Database;Username=$user;Password=$password"
    }
}
function Initialize-CSharpRole($Settings, [string]$Password) {
    $psql = Join-Path $Settings.pgBin 'psql.exe'
    $superFile = Join-Path $RuntimeDirectory 'pg-super.password'
    if (-not (Test-Path -LiteralPath $psql)) { throw 'PostgreSQL не найден. Запустите setup.cmd.' }
    if (-not (Test-Path -LiteralPath $superFile)) { throw 'Не найден пароль администратора PostgreSQL. Запустите setup.cmd.' }
    $previousPassword = $env:PGPASSWORD
    try {
        $env:PGPASSWORD = (Get-Content -LiteralPath $superFile -Raw).Trim()
        $exists = & $psql -h 127.0.0.1 -p $Settings.databasePort -U toir_setup -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='toir_app'" 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'Не удалось подключиться к PostgreSQL для создания роли toir_app.' }
        $escaped = $Password.Replace("'", "''")
        if (($exists | Out-String).Trim() -ne '1') {
            "CREATE ROLE toir_app LOGIN PASSWORD '$escaped';" | & $psql -h 127.0.0.1 -p $Settings.databasePort -U toir_setup -d postgres -v ON_ERROR_STOP=1 -q
            if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать пользователя toir_app.' }
        } else {
            # Пароль роли всегда синхронизируется с runtime\.env.
            "ALTER ROLE toir_app WITH LOGIN PASSWORD '$escaped';" | & $psql -h 127.0.0.1 -p $Settings.databasePort -U toir_setup -d postgres -v ON_ERROR_STOP=1 -q
            if ($LASTEXITCODE -ne 0) { throw 'Не удалось обновить пароль пользователя toir_app.' }
        }
    } finally {
        $env:PGPASSWORD = $previousPassword
    }
}
function Initialize-CSharpDatabase($Settings, $Target) {
    $pgBin = $Settings.pgBin
    $psql = Join-Path $pgBin 'psql.exe'
    $createdb = Join-Path $pgBin 'createdb.exe'
    if (-not (Test-Path -LiteralPath $psql)) { throw 'PostgreSQL не найден. Запустите setup.cmd.' }
    $superFile = Join-Path $RuntimeDirectory 'pg-super.password'
    $previousPassword = $env:PGPASSWORD
    try {
        if (Test-Path -LiteralPath $superFile) {
            $env:PGPASSWORD = (Get-Content -LiteralPath $superFile -Raw).Trim()
            $admin = 'toir_setup'
        } else {
            $env:PGPASSWORD = $Target.Password
            $admin = $Target.Username
        }
        $exists = & $psql -h $Target.Host -p $Target.Port -U $admin -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$($Target.Database)'" 2>$null
        if ($LASTEXITCODE -ne 0) { throw "Не удалось подключиться к PostgreSQL для создания базы $($Target.Database)." }
        if (($exists | Out-String).Trim() -eq '1') { return }
        Invoke-Checked $createdb @('-h', $Target.Host, '-p', "$($Target.Port)", '-U', $admin, '-O', $Target.Username, '-E', 'UTF8', $Target.Database)
    } finally {
        $env:PGPASSWORD = $previousPassword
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
function ConvertTo-ProcessRecord($Value) {
    # Старые state-файлы писали PID числом; новые — объектом { id, startedAt }.
    if (-not $Value) { return $null }
    if ($Value -is [int] -or $Value -is [long] -or $Value -is [double] -or $Value -is [decimal] -or $Value -is [string]) {
        return @{ id = [int]$Value }
    }
    return $Value
}
function Test-OwnedProcess($Record,[string]$Kind) {
    if (-not $Record -or -not $Record.id) { return $false }
    $process=Get-CimInstance Win32_Process -Filter "ProcessId=$($Record.id)" -ErrorAction SilentlyContinue
    if (-not $process -or -not $process.CommandLine) { return $false }
    $normal=$process.CommandLine.Replace('/','\')
    if ($normal.IndexOf($ProjectRoot,[StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
    if ($Kind -eq 'api' -and $normal -notmatch 'Toir\.Api|backend') { return $false }
    if ($Kind -eq 'csharp' -and $normal -notmatch 'Toir\.Api|backend') { return $false }
    if ($Kind -eq 'web' -and $normal -notmatch 'vite|serve\.mjs') { return $false }
    # Старые state-файлы писали только PID: владение подтверждено корнем и командой.
    if (-not $Record.startedAt) { return $true }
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
    if (-not $Settings.pgBin) { throw 'PostgreSQL не найден. Запустите setup.cmd.' }
    $pgCtl=Join-Path $Settings.pgBin 'pg_ctl.exe'
    if (-not (Test-Path -LiteralPath $pgCtl)) { throw "Не найден $pgCtl. Запустите setup.cmd." }
    if (-not (Test-PostgresDataVersion $Settings.pgBin)) {
        $dataVersion=((Get-Content -LiteralPath (Join-Path $RuntimeDirectory 'postgres\pgdata\PG_VERSION') -Raw).Trim())
        throw "База данных создана PostgreSQL $dataVersion, а найден другой сервер. Запустите setup.cmd или скопируйте runtime\postgres\pgsql с исходного компьютера."
    }
    $pgData=Join-Path $RuntimeDirectory 'postgres\pgdata'
    # A data directory copied from another computer may keep a stale lock file.
    $lockFile=Join-Path $pgData 'postmaster.pid'
    if(Test-Path -LiteralPath $lockFile){
        $lockId=0
        $firstLine=(Get-Content -LiteralPath $lockFile -TotalCount 1 -ErrorAction SilentlyContinue)
        if([int]::TryParse("$firstLine".Trim(),[ref]$lockId)){
            $lockProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$lockId" -ErrorAction SilentlyContinue
            if(-not $lockProcess -or $lockProcess.Name -ne 'postgres.exe'){
                Remove-Item -LiteralPath $lockFile -Force -ErrorAction SilentlyContinue
            }
        }
    }
    & $pgCtl -D $pgData status 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { return }
    Assert-FreePort $Settings.databasePort
    $ctlArguments=@('-D',$pgData,'-l',(Join-Path $RuntimeDirectory 'postgres.log'),'-w','-t','45','-o',"-p $($Settings.databasePort) -h 127.0.0.1",'start')
    $controller=Start-Process -FilePath $pgCtl -ArgumentList (($ctlArguments | ForEach-Object { Quote-ProcessArgument $_ }) -join ' ') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $RuntimeDirectory 'pg-start.out.log') -RedirectStandardError (Join-Path $RuntimeDirectory 'pg-start.err.log') -PassThru
    if(-not $controller.WaitForExit(60000)){throw 'Тайм-аут запуска PostgreSQL. Смотрите runtime/pg-start.err.log.'}
    if($controller.ExitCode -ne 0){
        # Some PostgreSQL builds return a non-zero code after a successful start.
        Start-Sleep -Milliseconds 500
        & $pgCtl -D $pgData status 2>$null | Out-Null
        if($LASTEXITCODE -ne 0){throw 'Не удалось запустить PostgreSQL. Смотрите runtime/pg-start.err.log.'}
    }
}
