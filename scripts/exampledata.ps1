. (Join-Path $PSScriptRoot 'common.ps1')
if (-not (Test-Path -LiteralPath $SettingsPath)) { throw 'First run setup.cmd. Example data is always an explicit second step.' }
$settings = Read-Settings
Load-ServerEnvironment
Start-Database $settings
$target = Get-CSharpConnection 'toir_csharp'
$previous = $env:DATABASE_URL
$env:DATABASE_URL = $target.ConnectionString
try {
    $project = Join-Path $BackendDirectory 'src\Toir.Api\Toir.Api.csproj'
    Invoke-Checked $settings.dotnet @('run','--project',$project,'-c','Release','--no-launch-profile','--','--migrate')
    Invoke-Checked $settings.dotnet @('run','--project',$project,'-c','Release','--no-build','--no-launch-profile','--','--example-data')
    Write-Host 'Refresh the application: example equipment, history and calendar are available through the API.' -ForegroundColor Green
} finally { $env:DATABASE_URL = $previous }
