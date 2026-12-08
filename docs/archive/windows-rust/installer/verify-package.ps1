param([string]$SetupFile)
$ErrorActionPreference='Stop'
$projectRoot=Split-Path -Parent $PSScriptRoot
if (-not $SetupFile) { $SetupFile=Join-Path $projectRoot 'Готовая поставка\ToirProf-0.1.0-Setup.exe' }
$uninstallKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{FCA58951-22B6-4FBC-9F15-A9675AF1189B}_is1'
if (Test-Path -LiteralPath $uninstallKey) { throw 'ТОиР-Проф уже установлен. Проверка остановлена, существующая установка не изменена.' }
$testRoot=Join-Path $projectRoot ('.test-data\installer-'+[Guid]::NewGuid().ToString('N'))
$appFolder=[System.IO.Path]::GetFullPath((Join-Path $testRoot 'app'))
$workspacePrefix=[System.IO.Path]::GetFullPath($projectRoot).TrimEnd('\')+'\'
if (-not $appFolder.StartsWith($workspacePrefix,[System.StringComparison]::OrdinalIgnoreCase)) { throw 'Проверочная папка должна быть внутри проекта' }
$userFolder=Join-Path $testRoot 'user-data'
New-Item -ItemType Directory -Path $testRoot,$userFolder -Force | Out-Null
$sentinel=Join-Path $userFolder 'keep-user-data.txt'
[System.IO.File]::WriteAllText($sentinel,'Проверочные записи должны сохраниться после удаления.')
$sentinelHash=(Get-FileHash -LiteralPath $sentinel).Hash
$group='ТОиР-Проф'
$programs=[Environment]::GetFolderPath('Programs')
if(Test-Path -LiteralPath (Join-Path $programs $group)){throw 'Папка ярлыков ТОиР-Проф уже существует. Существующие ярлыки не изменены.'}
$desktop=[Environment]::GetFolderPath('DesktopDirectory')
$desktopLink=Join-Path $desktop 'ТОиР-Проф.lnk'
$checkDesktop=-not (Test-Path -LiteralPath $desktopLink)
$tasks=if($checkDesktop){'/TASKS=desktopicon'}else{'/TASKS=!desktopicon'}
function Assert-Check([bool]$condition,[string]$message) { if(-not $condition){throw $message} }
function Invoke-Setup([string]$log) {
    $arguments=@('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/CURRENTUSER',('/DIR="'+$appFolder+'"'),('/GROUP="'+$group+'"'),$tasks,('/LOG="'+$log+'"'))
    $process=Start-Process -FilePath $SetupFile -ArgumentList $arguments -PassThru -Wait -WindowStyle Hidden
    Assert-Check ($process.ExitCode -eq 0) "Установка завершилась с кодом $($process.ExitCode). Лог: $log"
}

Invoke-Setup (Join-Path $testRoot 'install.log')
$installed=Join-Path $appFolder 'toir-prof.exe'
$uninstaller=Join-Path $appFolder 'unins000.exe'
Assert-Check (Test-Path -LiteralPath $installed) 'EXE не установлен'
Assert-Check (Test-Path -LiteralPath $uninstaller) 'Штатный удалитель не создан'
Assert-Check (Test-Path -LiteralPath (Join-Path $appFolder 'unins000.dat')) 'Нет журнала удаления'
Assert-Check ((Get-FileHash -LiteralPath $installed).Hash -eq (Get-FileHash -LiteralPath (Join-Path $projectRoot 'dist\toir-prof.exe')).Hash) 'Установлен другой EXE'
$registration=Get-ItemProperty -LiteralPath $uninstallKey
Assert-Check ($registration.DisplayName -eq 'ТОиР-Проф') 'Неверное имя приложения в Windows'
Assert-Check ($registration.DisplayVersion -eq '0.1.0') 'Неверная версия в Windows'
Assert-Check ($registration.InstallLocation.TrimEnd('\') -eq $appFolder.TrimEnd('\')) 'Неверная папка в реестре'
$menuFolder=Join-Path $programs $group
Assert-Check (Test-Path -LiteralPath (Join-Path $menuFolder 'ТОиР-Проф.lnk')) 'Не создан ярлык меню Пуск'
Assert-Check (Test-Path -LiteralPath (Join-Path $menuFolder 'Удалить ТОиР-Проф.lnk')) 'Не создан ярлык удаления'
if($checkDesktop){Assert-Check (Test-Path -LiteralPath $desktopLink) 'Не создан ярлык рабочего стола'}
$launcher=Join-Path $projectRoot 'Готовая поставка\ToirProf-Uninstall.exe'
$probe=Start-Process -FilePath $launcher -ArgumentList '--check' -PassThru -Wait -WindowStyle Hidden
Assert-Check ($probe.ExitCode -eq 0) 'Запускатель удаления не обнаружил установку'

Invoke-Setup (Join-Path $testRoot 'reinstall.log')
Assert-Check ((Get-FileHash -LiteralPath $sentinel).Hash -eq $sentinelHash) 'Повторная установка изменила данные'
Assert-Check (Test-Path -LiteralPath $installed) 'Повторная установка потеряла EXE'

# Удаляется только свежая проверочная установка внутри подтверждённого пути
# проекта. Существующая установка была исключена до начала проверки.
$arguments=@('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART',('/LOG="'+(Join-Path $testRoot 'uninstall.log')+'"'))
$remove=Start-Process -FilePath $uninstaller -ArgumentList $arguments -PassThru -Wait -WindowStyle Hidden
Assert-Check ($remove.ExitCode -eq 0) "Удаление: код $($remove.ExitCode)"
Assert-Check (-not (Test-Path -LiteralPath $installed)) 'EXE остался после удаления'
Assert-Check (-not (Test-Path -LiteralPath $uninstallKey)) 'Запись Windows осталась после удаления'
Assert-Check (-not (Test-Path -LiteralPath (Join-Path $menuFolder 'ТОиР-Проф.lnk'))) 'Остался ярлык Пуск'
if($checkDesktop){Assert-Check (-not (Test-Path -LiteralPath $desktopLink)) 'Остался ярлык рабочего стола'}
Assert-Check ((Get-FileHash -LiteralPath $sentinel).Hash -eq $sentinelHash) 'Удаление изменило пользовательские данные'
$probe=Start-Process -FilePath $launcher -ArgumentList '--check' -PassThru -Wait -WindowStyle Hidden
Assert-Check ($probe.ExitCode -eq 3) 'Запускатель считает удалённую программу установленной'
[ordered]@{result='passed';installedHashMatches=$true;registration=$true;startMenu=$true;desktopShortcut=$checkDesktop;reinstall=$true;uninstall=$true;userDataPreserved=$true;launcherProbe=$true;testRoot=$testRoot} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $testRoot 'result.json') -Encoding utf8
Write-Output "Установка, повторная установка и удаление проверены. Результаты: $testRoot"

