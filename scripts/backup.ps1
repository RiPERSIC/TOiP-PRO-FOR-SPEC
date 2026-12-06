param([string]$OutputDirectory='')
. (Join-Path $PSScriptRoot 'common.ps1')
$settings=Read-Settings
Load-ServerEnvironment
if(-not $OutputDirectory){$OutputDirectory=Join-Path $ProjectRoot 'backups'}
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$databaseUri=[Uri]$env:DATABASE_URL
$credentials=$databaseUri.UserInfo.Split(':',2)
$previousPgPassword=$env:PGPASSWORD
try{
    $env:PGPASSWORD=[Uri]::UnescapeDataString($credentials[1])
    $target=Join-Path $OutputDirectory ('toir-'+[DateTime]::Now.ToString('yyyyMMdd-HHmmss-fff')+'.dump')
    Invoke-Checked (Join-Path $settings.pgBin 'pg_dump.exe') @('-h',$databaseUri.Host,'-p',"$($databaseUri.Port)",'-U',[Uri]::UnescapeDataString($credentials[0]),'-d',$databaseUri.AbsolutePath.TrimStart('/'),'-Fc','-f',$target)
    Write-Host "Резервная копия создана: $target"
}finally{$env:PGPASSWORD=$previousPgPassword}
