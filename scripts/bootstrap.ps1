# Автоматическая установка C#-стенда без запуска.
param([switch]$SkipWebDependencies)
. (Join-Path $PSScriptRoot 'common.ps1')
& (Join-Path $PSScriptRoot 'setup.ps1') -SkipWebDependencies:$SkipWebDependencies
exit $LASTEXITCODE
