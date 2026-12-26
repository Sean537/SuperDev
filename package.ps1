param([string]$QtRoot='H:\Qt', [switch]$PortableOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$compiler="$QtRoot\Tools\mingw1510_64"
$qt="$QtRoot\6.12.1\mingw_64"
$env:Path="$QtRoot\Tools\CMake_64\bin;$QtRoot\Tools\Ninja;$compiler\bin;$qt\bin;$env:Path"
function Assert-BuildStep { if($LASTEXITCODE -ne 0){ throw "Build failed: $LASTEXITCODE" } }
function Copy-ReleaseTree($source,$target) {
    robocopy $source $target /E /MT:8 /R:1 /W:1 /NP /NFL /NDL /NJH /NJS
    if($LASTEXITCODE -lt 0 -or $LASTEXITCODE -ge 8){throw "Copy failed: $source"}
}
New-Item -ItemType Directory -Path build-release/web -Force | Out-Null
if(!(Test-Path build-release/webview.zip)){
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile build-release/webview.zip
}
if((Get-FileHash build-release/webview.zip).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'){throw "Invalid WebView2 SDK"}
tar.exe -xf build-release/webview.zip -C build-release/web build/native/include/WebView2.h build/native/x64/WebView2Loader.dll LICENSE.txt
Assert-BuildStep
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
Copy-ReleaseTree "$stage/packages/ide/data" dist/SuperDev-0.2.1
tar.exe -a -cf dist/SuperDev-0.2.1-Portable.zip -C "$stage/packages/ide/data" .
Assert-BuildStep
if(!$PortableOnly){
    Copy-ReleaseTree installer/packages/ide/meta "$stage/packages/ide/meta"
    & "$QtRoot\Tools\QtInstallerFramework\4.11\bin\binarycreator.exe" --offline-only --compression 1 -c installer/config.xml -p "$stage/packages" dist/SuperDev-0.2.1-Setup.exe
    Assert-BuildStep
}
