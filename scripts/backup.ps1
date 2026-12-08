param([string]$OutputDirectory = '')
. (Join-Path $PSScriptRoot 'common.ps1')
$settings = Read-Settings
Load-ServerEnvironment
$target = Get-CSharpConnection 'toir_csharp'
if (-not $OutputDirectory) { $OutputDirectory = Join-Path $ProjectRoot 'backups' }
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$previousPgPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $target.Password
    $file = Join-Path $OutputDirectory ('toir_csharp-' + [DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff') + '.dump')
    Invoke-Checked (Join-Path $settings.pgBin 'pg_dump.exe') @(
        '-h', $target.Host, '-p', "$($target.Port)", '-U', $target.Username,
        '-d', $target.Database, '-Fc', '-f', $file
    )
    Write-Host "Резервная копия создана: $file"
} finally {
    $env:PGPASSWORD = $previousPgPassword
}
