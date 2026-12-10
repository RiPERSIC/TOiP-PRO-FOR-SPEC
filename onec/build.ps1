param(
    [Parameter(Mandatory=$true)][string]$Infobase,
    [string]$Platform = 'C:\Program Files (x86)\1cv8\8.3.27.2170\bin\1cv8.exe'
)
$ErrorActionPreference='Stop'
if (!(Test-Path -LiteralPath $Infobase)) { throw 'Infobase directory does not exist' }
if (!(Test-Path -LiteralPath $Platform)) { throw 'Pass -Platform with the installed licensed 1cv8.exe path' }
$outdir=Join-Path $PSScriptRoot 'bin'
$logdir=Join-Path $PSScriptRoot '.local'
New-Item -ItemType Directory -Force -Path $outdir,$logdir | Out-Null
$args1c=@('DESIGNER','/F',('"'+$Infobase+'"'),'/LoadExternalDataProcessorOrReportFromFiles',
    ('"'+(Join-Path $PSScriptRoot 'src\TOIRIntegration.xml')+'"'),
    ('"'+(Join-Path $outdir 'TOIRIntegration.epf')+'"'),'/DisableStartupDialogs',
    '/Out',('"'+(Join-Path $logdir 'build.log')+'"'),'/DumpResult',('"'+(Join-Path $logdir 'build.result')+'"'))
$process=Start-Process -FilePath $Platform -ArgumentList $args1c -WindowStyle Hidden -PassThru -Wait
Get-Content (Join-Path $logdir 'build.log')
if ((Get-Content (Join-Path $logdir 'build.result') -Raw).Trim() -ne '0') { throw '1C build failed. Close Designer for this base and inspect onec/.local/build.log' }
Write-Output (Join-Path $outdir 'TOIRIntegration.epf')
