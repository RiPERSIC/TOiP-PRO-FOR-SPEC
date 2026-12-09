param([switch]$Desktop, [switch]$Web)
. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) { throw 'First run setup.cmd to install the local PostgreSQL stand.' }
$settings = Read-Settings
Load-ServerEnvironment
Start-Database $settings
$target = Get-CSharpConnection 'toir_test_python'
Initialize-CSharpDatabase $settings $target
$python = Join-Path $ProjectRoot 'qa\.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) { Invoke-Checked 'python' @('-m','venv',(Join-Path $ProjectRoot 'qa\.venv')) }
Invoke-Checked $python @('-m','pip','install','-r',(Join-Path $ProjectRoot 'qa\requirements.txt'))
if ($Web) { Invoke-Checked $python @('-m','pip','install','-q','-r',(Join-Path $ProjectRoot 'qa\requirements-web.txt')) }
$previous = $env:QA_DATABASE_URL
$previousWeb = $env:TOIR_WEB_URL
$env:QA_DATABASE_URL = $target.ConnectionString
if ($Web -and -not $env:TOIR_WEB_URL) { $env:TOIR_WEB_URL = "http://localhost:$($settings.webPort)" }
try {
    Push-Location -LiteralPath $ProjectRoot
    try {
        $arguments = @('-m','pytest','qa','--junitxml=artifacts/qa-python.xml','--html=artifacts/qa-python.html','--self-contained-html','--tb=short')
        if ($Desktop) { $arguments += '--desktop' }
        if ($Web) { $arguments += '--web' }
        Invoke-Checked $python $arguments
    } finally { Pop-Location }
} finally {
    $env:QA_DATABASE_URL = $previous
    $env:TOIR_WEB_URL = $previousWeb
}
