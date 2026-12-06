. (Join-Path $PSScriptRoot 'common.ps1')
$settings=Read-Settings
if(Test-Path -LiteralPath $StatePath){
    $state=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    foreach($kind in @('api','web')){ Write-Host ("{0}: {1}" -f $kind, (Test-OwnedProcess $state.$kind $kind)) }
}else{Write-Host 'API/Web: state-файл отсутствует.'}
& (Join-Path $settings.pgBin 'pg_ctl.exe') -D (Join-Path $RuntimeDirectory 'postgres\pgdata') status
foreach($url in @("http://127.0.0.1:$($settings.apiPort)/health","http://127.0.0.1:$($settings.webPort)/")){
    try{Wait-Http $url 3;Write-Host "$url -> 200"}catch{Write-Host "$url -> недоступен"}
}
