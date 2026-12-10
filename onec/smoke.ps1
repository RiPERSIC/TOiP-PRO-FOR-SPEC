param([Parameter(Mandatory=$true)][string]$Infobase,[switch]$Exchange,[switch]$ExternalFile,
 [string]$ApiUrl='https://toip-pro-for-spec.onrender.com/api/v1')
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $Infobase).Path
if($base.Contains('"')){throw 'Invalid infobase path'}
$local=Join-Path $PSScriptRoot '.local'
New-Item -ItemType Directory -Force $local|Out-Null
$report=Join-Path $local 'native-selftest.json'
$start=New-Object Diagnostics.ProcessStartInfo
$start.FileName=Join-Path $env:WINDIR 'SysWOW64\cscript.exe'
$start.Arguments='//Nologo "'+(Join-Path $PSScriptRoot 'native-check.js')+'" "'+$base+'" "'+$report+'"'
if($Exchange){$start.Arguments+=' --exchange'}
elseif($ExternalFile){$start.Arguments+=' --selftest'}
if($ExternalFile){$start.Arguments+=' "'+(Join-Path $PSScriptRoot 'bin\TOIRIntegration.epf')+'"'}
$start.UseShellExecute=$false
$start.CreateNoWindow=$true
$start.RedirectStandardInput=$true
$start.RedirectStandardOutput=$true
$start.RedirectStandardError=$true
$credential=$null
try {
 if($Exchange){$credential=Get-Credential -Message 'Engineer or administrator account on the TOIR API'}
 $process=[Diagnostics.Process]::Start($start)
 if($Exchange){
  foreach($value in @($ApiUrl,$credential.UserName,$credential.GetNetworkCredential().Password)){
   $process.StandardInput.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($value)))
  }
 }
 $process.StandardInput.Close()
 $output=$process.StandardOutput.ReadToEnd()
 $errors=$process.StandardError.ReadToEnd()
 $process.WaitForExit()
 if($process.ExitCode -ne 0){throw ('Native 1C check failed. Install TOIRHosted.cfe first. '+$output+' '+$errors)}
 Get-Content -LiteralPath $report -Encoding UTF8
 if($Exchange){Get-Content -LiteralPath ($report+'.exchange.txt') -Encoding UTF8}
}finally{$credential=$null}
