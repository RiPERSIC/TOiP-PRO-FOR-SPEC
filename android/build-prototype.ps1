param(
    [switch]$Offline,
    [switch]$DeviceTests
)

$ErrorActionPreference = 'Stop'
$previousJavaHome = $env:JAVA_HOME
$previousGradleHome = $env:GRADLE_USER_HOME
$projectDirectory = $PSScriptRoot
$siblingCache = Join-Path (Split-Path $projectDirectory -Parent) 'TOiPAPP-gradle-cache'
$taskGradleHome = if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } elseif (Test-Path -LiteralPath $siblingCache) { $siblingCache } else { Join-Path $projectDirectory '.gradle-user-home' }
$jdkCandidates = @(
    $env:JAVA_HOME,
    (Join-Path $env:ProgramFiles 'Android\Android Studio\jbr')
)
$selectedJdk = $null
foreach ($candidate in $jdkCandidates) {
    if ($candidate -and (Test-Path -LiteralPath (Join-Path $candidate 'bin\java.exe'))) {
        $versionOutput = (& (Join-Path $candidate 'bin\java.exe') -version 2>&1 | Out-String)
        if ($versionOutput -match 'version "25\.') { $selectedJdk = $candidate; break }
    }
}
if (-not $selectedJdk) {
    throw 'Нужен JDK 25. Укажите JAVA_HOME или установите JDK через Android Studio.'
}

try {
    $env:JAVA_HOME = $selectedJdk
    $env:GRADLE_USER_HOME = $taskGradleHome
    $standaloneGradle = Join-Path $taskGradleHome 'gradle-9.6.0\bin\gradle.bat'
    $gradleCommand = if (Test-Path -LiteralPath $standaloneGradle) { $standaloneGradle } else { Join-Path $projectDirectory 'gradlew.bat' }
    $gradleArguments = @(
        "-Dorg.gradle.java.installations.paths=$($selectedJdk.Replace('\', '/'))",
        '-p', $projectDirectory,
        ':app:assembleDebug', ':app:testDebugUnitTest', ':app:lintDebug',
        '--no-daemon', '--console=plain'
    )
    if ($Offline) { $gradleArguments += '--offline' }
    if ($DeviceTests) { $gradleArguments += ':app:connectedDebugAndroidTest' }
    & $gradleCommand @gradleArguments
    $resultCode = $LASTEXITCODE
} finally {
    $env:JAVA_HOME = $previousJavaHome
    $env:GRADLE_USER_HOME = $previousGradleHome
}
exit $resultCode
