. (Join-Path $PSScriptRoot 'common.ps1')
$settings=Read-Settings
if(Test-Path -LiteralPath $StatePath){
    $state=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    foreach($kind in @('api','csharp','web')){ Write-Host ("{0}: {1}" -f $kind, (Test-OwnedProcess $state.$kind $kind)) }
    if($state.csharpPort){ Write-Host ("csharp url: http://127.0.0.1:{0}/api/v1" -f $state.csharpPort) }
}else{Write-Host 'API/Web: state-файл отсутствует.'}
& (Join-Path $settings.pgBin 'pg_ctl.exe') -D (Join-Path $RuntimeDirectory 'postgres\pgdata') status
$urls=@("http://127.0.0.1:$($settings.apiPort)/health","http://127.0.0.1:$($settings.webPort)/")
if($state -and $state.csharpPort){ $urls += "http://127.0.0.1:$($state.csharpPort)/health" }
foreach($url in $urls){
    try{Wait-Http $url 3;Write-Host "$url -> 200"}catch{Write-Host "$url -> недоступен"}
}
