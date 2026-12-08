param(
    [switch]$SkipAppBuild,
    [string]$CompilerPath
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$packageRoot = Join-Path $projectRoot 'Готовая поставка'
$appVersion = '0.1.0'

if (-not $SkipAppBuild) {
    & (Join-Path $projectRoot 'cargo.ps1') build --release --locked
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось собрать приложение' }
}
$releaseBinary = Join-Path $projectRoot 'target\release\toir-prof.exe'
if (-not (Test-Path -LiteralPath $releaseBinary)) { throw 'Сначала соберите release-приложение' }
New-Item -ItemType Directory -Path $packageRoot,(Join-Path $projectRoot 'dist') -Force | Out-Null
$portableBinary = Join-Path $projectRoot 'dist\toir-prof.exe'
if (-not (Test-Path -LiteralPath $portableBinary) -or (Get-FileHash -LiteralPath $releaseBinary).Hash -ne (Get-FileHash -LiteralPath $portableBinary).Hash) {
    Copy-Item -LiteralPath $releaseBinary -Destination $portableBinary -Force
}
Copy-Item -LiteralPath $releaseBinary -Destination (Join-Path $packageRoot ("ToirProf-$appVersion-Portable.exe")) -Force

if (-not $CompilerPath) {
    $candidates = @(
        (Join-Path $projectRoot '.tools\InnoSetup7\ISCC.exe'),
        (Join-Path ${env:ProgramFiles} 'Inno Setup 7\ISCC.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 7\ISCC.exe')
    )
    $CompilerPath = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $CompilerPath) { $command = Get-Command ISCC.exe -ErrorAction SilentlyContinue; if ($command) { $CompilerPath = $command.Source } }
}
if (-not $CompilerPath -or -not (Test-Path -LiteralPath $CompilerPath)) { throw 'Установите Inno Setup 7 и передайте -CompilerPath <путь к ISCC.exe>' }
& $CompilerPath ('/DAppVersion=' + $appVersion) ('/DPackageOutput=' + $packageRoot) (Join-Path $PSScriptRoot 'toir-prof.iss')
if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать установщик' }

$localRustc = Join-Path $projectRoot '.tools\rustup\toolchains\stable-x86_64-pc-windows-gnu\bin\rustc.exe'
if (Test-Path -LiteralPath $localRustc) { $rustc = $localRustc } else { $rustc = (Get-Command rustc -ErrorAction Stop).Source }
$sysroot = (& $rustc --print sysroot).Trim()
$rustVersion = & $rustc -vV
$hostLine = $rustVersion | Where-Object { $_ -like 'host: *' }
$hostTarget = $hostLine.Substring(6).Trim()
$remover = Join-Path $packageRoot 'ToirProf-Uninstall.exe'
$rustArgs = @((Join-Path $PSScriptRoot 'uninstall.rs'),'--edition=2024','-C','opt-level=s','-C','strip=symbols','-o',$remover)
if ($hostTarget -eq 'x86_64-pc-windows-gnu') {
    $linker = Join-Path $sysroot 'lib\rustlib\x86_64-pc-windows-gnu\bin\rust-lld.exe'
    $rustArgs += @('-C',('linker='+$linker),'-C','linker-flavor=ld.lld','-C','link-self-contained=yes')
}
& $rustc @rustArgs
if ($LASTEXITCODE -ne 0) { throw 'Не удалось создать запускатель удаления' }

# Явный список исходников исключает рекурсию архива, данные пользователя,
# кеш компиляции, toolchain и бинарные результаты предыдущих сборок.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$sourceZip = Join-Path $packageRoot ("ToirProf-$appVersion-source.zip")
$temporaryZip = Join-Path $packageRoot ('source-'+[Guid]::NewGuid().ToString('N')+'.tmp')
$archive = [System.IO.Compression.ZipFile]::Open($temporaryZip,[System.IO.Compression.ZipArchiveMode]::Create)
try {
    $sourceEntries = @('src','tests','examples','docs','installer','.cargo','Cargo.toml','Cargo.lock','cargo.ps1','README.md','.gitignore')
    foreach ($entry in $sourceEntries) {
        $entryPath = Join-Path $projectRoot $entry
        if (-not (Test-Path -LiteralPath $entryPath)) { throw "Не найден исходный файл: $entry" }
        $files = if ((Get-Item -LiteralPath $entryPath).PSIsContainer) { Get-ChildItem -LiteralPath $entryPath -File -Recurse -Force } else { Get-Item -LiteralPath $entryPath }
        foreach ($file in $files) {
            $relativePath = $file.FullName.Substring($projectRoot.Length+1).Replace('\','/')
            $zipPath = 'ToirProf-'+$appVersion+'/'+$relativePath
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.FullName,$zipPath,[System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
        }
    }
} finally { $archive.Dispose() }
Move-Item -LiteralPath $temporaryZip -Destination $sourceZip -Force

$instructions = @'
ТОиР-Проф — готовая поставка для Windows 10/11 (64 бита)

ToirProf-0.1.0-Setup.exe — установщик. Выбор папки, ярлыки, запись в приложениях Windows. Установка для текущего пользователя, без прав администратора.

ToirProf-Uninstall.exe — запуск штатного мастера удаления. Можно также удалить программу через «Параметры Windows → Приложения → ТОиР-Проф». Запускайте удаление из той же учётной записи Windows, где установлено приложение.

ToirProf-0.1.0-Portable.exe — готовое приложение для запуска без установки. Удалитель удаляет установленную копию, а не этот переносимый файл или архив исходников.

ToirProf-0.1.0-source.zip — весь код проекта, Cargo.lock, тесты, документация и исходники установщика/удалителя. Кеши сборки, скачанные инструменты и пользовательские записи исключены. Для самостоятельной сборки установите Rust и Inno Setup; инструкция находится в README.md и installer/README.md внутри архива.

Данные хранятся в PostgreSQL на сервере. Пароли и токены не сохраняются клиентом. Экспортированные отчёты находятся по выбранному пользователем пути. Удаление клиента не изменяет серверную базу.

Для работы запустите общий backend и войдите по серверному email/паролю. Адрес по умолчанию http://localhost:8000/api/v1. Требуется системный curl.exe (Windows 10/11).

CHECKSUMS.sha256 содержит SHA256 файлов поставки. Файлы проекта не подписаны сертификатом издателя.
'@
[System.IO.File]::WriteAllText((Join-Path $packageRoot 'ПРОЧИТАЙТЕ.txt'),$instructions,[System.Text.UTF8Encoding]::new($true))
$checksums = Get-ChildItem -LiteralPath $packageRoot -File | Where-Object { $_.Name -ne 'CHECKSUMS.sha256' } | Sort-Object Name | ForEach-Object { $digest=Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256; $digest.Hash.ToLowerInvariant()+'  '+$_.Name }
[System.IO.File]::WriteAllLines((Join-Path $packageRoot 'CHECKSUMS.sha256'),$checksums,[System.Text.UTF8Encoding]::new($false))
Write-Output "Поставка готова: $packageRoot"

