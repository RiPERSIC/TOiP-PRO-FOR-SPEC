. (Join-Path $PSScriptRoot 'common.ps1')
$settings=Read-Settings
if(Test-Path -LiteralPath $StatePath){
    $state=Get-Content -LiteralPath $StatePath -Raw | ConvertFrom-Json
    $entries=@(
        @{Name='api';Record=(ConvertTo-ProcessRecord $state.api);Kind='api'},
        @{Name='csharp';Record=(ConvertTo-ProcessRecord $state.csharp);Kind='csharp'},
        @{Name='web';Record=(ConvertTo-ProcessRecord $state.web);Kind='web'}
    )
    # Старые state-файлы хранили два web-процесса (mock/real).
    if($state.webMock){ $entries += @{Name='webMock';Record=(ConvertTo-ProcessRecord $state.webMock);Kind='web'} }
    if($state.webReal){ $entries += @{Name='webReal';Record=(ConvertTo-ProcessRecord $state.webReal);Kind='web'} }
    foreach($entry in $entries){ Write-Host ("{0}: {1}" -f $entry.Name, (Test-OwnedProcess $entry.Record $entry.Kind)) }
    if($state.csharpPort){ Write-Host ("csharp url: http://127.0.0.1:{0}/api/v1" -f $state.csharpPort) }
}else{Write-Host 'API/Web: state-файл отсутствует.'}
& (Join-Path $settings.pgBin 'pg_ctl.exe') -D (Join-Path $RuntimeDirectory 'postgres\pgdata') status
$urls=@("http://127.0.0.1:$($settings.apiPort)/health","http://127.0.0.1:$($settings.webPort)/")
if($state -and $state.csharpPort){ $urls += "http://127.0.0.1:$($state.csharpPort)/health" }
foreach($url in $urls){
    try{Wait-Http $url 3;Write-Host "$url -> 200"}catch{Write-Host "$url -> недоступен"}
}
