# Automatic setup of the real server, without seed data.
param([switch]$SkipDependencies)
$ErrorActionPreference='Stop'
$ProjectRoot=Split-Path -Parent $PSScriptRoot
$RuntimeDirectory=Join-Path $ProjectRoot 'runtime'
$portable=Join-Path $RuntimeDirectory 'postgres\pgsql\bin\pg_ctl.exe'
$installed=Join-Path $env:ProgramFiles 'PostgreSQL'
$hasInstalled=$false
if(Test-Path -LiteralPath $installed){$hasInstalled=[bool](Get-ChildItem -LiteralPath $installed -Directory | Where-Object {Test-Path -LiteralPath (Join-Path $_.FullName 'bin\pg_ctl.exe')} | Select-Object -First 1)}
if(-not(Test-Path -LiteralPath $portable) -and -not $hasInstalled){
    New-Item -ItemType Directory -Path $RuntimeDirectory -Force | Out-Null
    $archive=Join-Path $RuntimeDirectory 'postgresql-17.6-1-windows-x64-binaries.zip'
    if(-not(Test-Path -LiteralPath $archive)){
        Write-Host 'Downloading portable PostgreSQL (first setup only)...'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://get.enterprisedb.com/postgresql/postgresql-17.6-1-windows-x64-binaries.zip' -OutFile "$archive.partial"
        Move-Item -LiteralPath "$archive.partial" -Destination $archive
    }
    Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $RuntimeDirectory 'postgres') -Force
}
& (Join-Path $PSScriptRoot 'setup.ps1') -SkipDependencies:$SkipDependencies
exit $LASTEXITCODE
