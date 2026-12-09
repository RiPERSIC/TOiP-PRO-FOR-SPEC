param([switch]$SkipDesktop, [switch]$SkipWeb, [switch]$SkipAndroid)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) { & (Join-Path $PSScriptRoot 'setup.ps1') }
$settings = Read-Settings
New-Item -ItemType Directory -Path $DistDirectory -Force | Out-Null

if (-not $SkipDesktop) {
    Write-Host '== Сборка Avalonia desktop ==' -ForegroundColor Cyan
    $desktopProject = Join-Path $DesktopDirectory 'src\Toir.Prof.Desktop\Toir.Prof.Desktop.csproj'
    $desktopOut = Join-Path $DistDirectory 'desktop\win-x64'
    if (Test-Path -LiteralPath $desktopOut) { Remove-Item -LiteralPath $desktopOut -Recurse -Force }
    Invoke-Checked $settings.dotnet @(
        'publish', $desktopProject, '-c', 'Release', '-r', 'win-x64',
        '--self-contained', 'true',
        '-p:PublishSingleFile=true',
        '-p:IncludeNativeLibrariesForSelfExtract=true',
        '-p:EnableCompressionInSingleFile=true',
        '-o', $desktopOut
    )
    $artifactWindows = Join-Path $ProjectRoot 'artifacts\windows'
    New-Item -ItemType Directory -Path $artifactWindows -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $desktopOut 'Toir.Prof.Desktop.exe') -Destination (Join-Path $artifactWindows 'toir-prof.exe') -Force
    @(
        '@echo off',
        'setlocal',
        'set "TOIR_API_URL=http://127.0.0.1:5188/api/v1"',
        'start "" "%~dp0Toir.Prof.Desktop.exe"',
        'endlocal'
    ) | Set-Content -LiteralPath (Join-Path $desktopOut 'Запустить десктоп (C# API).cmd') -Encoding ascii
    Write-Host "Desktop: $desktopOut\Toir.Prof.Desktop.exe"
}

if (-not $SkipWeb) {
    Write-Host '== Сборка web ==' -ForegroundColor Cyan
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npm) { throw 'Не найден npm. Установите Node.js 20 или новее.' }
    Push-Location -LiteralPath $WebDirectory
    try {
        Invoke-Checked $npm.Source @('run', 'build')
    } finally {
        Pop-Location
    }
    Write-Host "Web: $(Join-Path $WebDirectory 'dist')"
}

if (-not $SkipAndroid) {
    Write-Host '== Сборка Android APK ==' -ForegroundColor Cyan
    $sdk = Set-AndroidEnvironment
    Write-Host "Android SDK: $sdk"
    Push-Location -LiteralPath $AndroidDirectory
    try {
        Invoke-Checked (Join-Path $AndroidDirectory 'gradlew.bat') @(':app:assembleDebug', '--no-daemon', '--console=plain')
    } finally {
        Pop-Location
    }
    $apk = Join-Path $AndroidDirectory 'app\build\outputs\apk\debug\app-debug.apk'
    if (-not (Test-Path -LiteralPath $apk)) { throw 'APK не найден после сборки.' }
    $distAndroid = Join-Path $DistDirectory 'android'
    New-Item -ItemType Directory -Path $distAndroid -Force | Out-Null
    Copy-Item -LiteralPath $apk -Destination (Join-Path $distAndroid 'TOiR-Prof-debug.apk') -Force
    $artifactAndroid = Join-Path $ProjectRoot 'artifacts\android'
    New-Item -ItemType Directory -Path $artifactAndroid -Force | Out-Null
    Copy-Item -LiteralPath $apk -Destination (Join-Path $artifactAndroid 'toir-prof.apk') -Force
    Write-Host "APK: $(Join-Path $distAndroid 'TOiR-Prof-debug.apk')"
}

Write-Host 'Сборка завершена.' -ForegroundColor Green
