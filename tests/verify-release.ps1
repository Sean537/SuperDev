param([string]$Compiler='H:/Qt/Tools/mingw1510_64/bin/g++.exe',[switch]$Online)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$testRoot="build-release/verify-"+[guid]::NewGuid()
New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
tar.exe -xf dist/SuperDev-0.2.1-Portable.zip -C $testRoot
if($LASTEXITCODE -ne 0 -or (Test-Path "$testRoot/compilers")){throw "Invalid release"}
Copy-Item examples/sum.cpp "$testRoot/sum.cpp"
Copy-Item examples/sum.cpp "$testRoot/main.cpp"
Copy-Item devcpp_source_code/Source/Tests/Project/TestProject.dev "$testRoot/test.dev"
$env:Path="$env:windir\System32;$env:windir"
$env:SUPERDEV_TEST_COMPILER=$Compiler
function Invoke-SuperDevTest([string]$Mode,[string]$File='sum.cpp'){
    $env:SUPERDEV_VERIFY=$Mode
    $p=Start-Process "$testRoot/SuperDev.exe" -ArgumentList "--smoke $testRoot/$File" -WindowStyle Hidden -PassThru -RedirectStandardError "$testRoot/$Mode.err"
    if(!$p.WaitForExit(46000)){ $p.Kill(); throw "$Mode timeout" }
    if($p.ExitCode -ne 0){throw "$Mode exited $($p.ExitCode). Check $testRoot"}
    Write-Output "Passed $Mode"
}
Write-Output $testRoot
Invoke-SuperDevTest setup
Invoke-SuperDevTest terminal
Invoke-SuperDevTest shell
Invoke-SuperDevTest gui test.dev
Invoke-SuperDevTest debug
if(Test-Path 'H:/Qt/Tools/QtCreator/bin/clang/bin/clangd.exe'){Invoke-SuperDevTest language}
if(Test-Path "C:/Program Files/Git/cmd/git.exe"){
    $env:Path+=";C:/Program Files/Git/cmd"
    Invoke-SuperDevTest git
}
if($Online){Invoke-SuperDevTest luogu}
$env:SUPERDEV_TEST_SAMPLE='1'
Invoke-SuperDevTest sample test.dev
