param([Parameter(Mandatory=$true)][string]$Infobase,
 [string]$Platform='C:\Program Files (x86)\1cv8\8.3.27.2170\bin\1cv8.exe')
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '.local'),(Join-Path $PSScriptRoot 'bin')|Out-Null
function Invoke-DesignerStep([string]$Label,[string[]]$Arguments){
 $log=Join-Path $PSScriptRoot ('.local\extension-'+$Label+'.log')
 $result=Join-Path $PSScriptRoot ('.local\extension-'+$Label+'.result')
 $all=@('DESIGNER','/F',('"'+$Infobase+'"'))+$Arguments+@('/DisableStartupDialogs','/Out',('"'+$log+'"'),'/DumpResult',('"'+$result+'"'))
 $process=Start-Process -FilePath $Platform -ArgumentList $all -WindowStyle Hidden -PassThru -Wait
 Get-Content -LiteralPath $log
 if((Get-Content -LiteralPath $result -Raw).Trim() -ne '0'){throw ('1C extension '+$Label+' failed')}
}
Invoke-DesignerStep 'load' @('/LoadConfigFromFiles',('"'+(Join-Path $PSScriptRoot 'extension-src')+'"'),'-Extension','TOIRHosted')
Invoke-DesignerStep 'check' @('/CheckModules','-ThinClient','-Server','-ExternalConnection','-Extension','TOIRHosted')
Invoke-DesignerStep 'export' @('/DumpCfg',('"'+(Join-Path $PSScriptRoot 'bin\TOIRHosted.cfe')+'"'),'-Extension','TOIRHosted')
Write-Output 'Native configuration extension is ready: onec/bin/TOIRHosted.cfe'
