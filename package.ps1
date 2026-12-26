param([string]$QtRoot='H:\Qt', [switch]$PortableOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$compiler="$QtRoot\Tools\mingw1510_64"
$qt="$QtRoot\6.12.1\mingw_64"
$env:Path="$QtRoot\Tools\CMake_64\bin;$QtRoot\Tools\Ninja;$compiler\bin;$qt\bin;$env:Path"
function Assert-BuildStep { if($LASTEXITCODE -ne 0){ throw "Build failed: $LASTEXITCODE" } }
function Copy-ReleaseTree($source,$target) {
    robocopy $source $target /E /MT:8 /NP /NFL /NDL /NJH /NJS
    if($LASTEXITCODE -ge 8){throw "Copy failed: $source"}
}
cmake -S . -B build-release -GNinja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_PREFIX_PATH=$qt"
Assert-BuildStep
cmake --build build-release -j4
Assert-BuildStep
ctest --test-dir build-release --output-on-failure
Assert-BuildStep
$stage="build-release/stage-"+[guid]::NewGuid()
cmake --install build-release --prefix "$stage/packages/ide/data"
Assert-BuildStep
windeployqt --release --no-translations --qmldir ui "$stage/packages/ide/data/SuperDev.exe"
Assert-BuildStep
Copy-ReleaseTree "$stage/packages/ide/data" dist/SuperDev
Copy-ReleaseTree $compiler dist/SuperDev/compilers/MinGW
if(!$PortableOnly){
    Copy-ReleaseTree installer/packages "$stage/packages"
    Copy-ReleaseTree $compiler "$stage/packages/mingw/data/compilers/MinGW"
    & "$QtRoot\Tools\QtInstallerFramework\4.11\bin\binarycreator.exe" --offline-only --compression 1 -c installer/config.xml -p "$stage/packages" dist/SuperDev-Setup.exe
    Assert-BuildStep
}
