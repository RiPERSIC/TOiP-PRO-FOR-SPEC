param([Parameter(ValueFromRemainingArguments=$true)][string[]]$CargoArguments)
$ErrorActionPreference = 'Stop'
$localCargo = Join-Path $PSScriptRoot '.tools\cargo\bin\cargo.exe'
if (Test-Path -LiteralPath $localCargo) {
    $env:CARGO_HOME = Join-Path $PSScriptRoot '.tools\cargo'
    $env:RUSTUP_HOME = Join-Path $PSScriptRoot '.tools\rustup'
    $toolchain = Join-Path $env:RUSTUP_HOME 'toolchains\stable-x86_64-pc-windows-gnu'
    $cargoExecutable = $localCargo
    $hostTarget = 'x86_64-pc-windows-gnu'
} else {
    $cargoExecutable = (Get-Command cargo -ErrorAction Stop).Source
    $toolchain = (& rustc --print sysroot).Trim()
    $hostLine = (& rustc -vV) | Where-Object { $_ -like 'host: *' }
    $hostTarget = $hostLine.Substring(6).Trim()
}
if ($hostTarget -eq 'x86_64-pc-windows-gnu') {
    $env:PATH = "$toolchain\bin;$toolchain\lib\rustlib\x86_64-pc-windows-gnu\bin;$toolchain\lib\rustlib\x86_64-pc-windows-gnu\bin\self-contained;$env:PATH"
    $env:CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER = Join-Path $toolchain 'lib\rustlib\x86_64-pc-windows-gnu\bin\rust-lld.exe'
}
& $cargoExecutable @CargoArguments
exit $LASTEXITCODE

