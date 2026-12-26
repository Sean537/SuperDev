param([string]$QtRoot='H:\Qt', [switch]$PortableOnly, [switch]$SkipInstall)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
function Assert-StudioStep { if ($LASTEXITCODE -ne 0) { throw "Build failed ($LASTEXITCODE)" } }

$version=(Get-Content tauri-app/package.json -Raw | ConvertFrom-Json).version
$manifest=Get-Content tauri-app/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
if($manifest.version -ne $version -or (Get-Content tauri-app/src-tauri/Cargo.toml -Raw) -notmatch ('(?m)^version = "'+[regex]::Escape($version)+'"')){throw 'Inconsistent application versions'}
$compiler="$QtRoot\Tools\mingw1510_64"
$qt="$QtRoot\6.12.1\mingw_64"
$env:Path="$QtRoot\Tools\CMake_64\bin;$QtRoot\Tools\Ninja;$compiler\bin;$qt\bin;$env:Path"
if(Test-Path build-release/gnu/bin/cargo.exe) {
    $env:CARGO_HOME="$PSScriptRoot\build-release\cargo"
    $env:Path="$PSScriptRoot\build-release\gnu\bin;$env:Path"
}
if(!$env:CARGO_TARGET_DIR){
    $env:CARGO_TARGET_DIR="$env:LOCALAPPDATA\SuperDevCargo03"
}
New-Item -ItemType Directory -Path build-release/web,dist -Force | Out-Null
if(!(Test-Path build-release/webview.zip)){
    Invoke-WebRequest 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' -OutFile build-release/webview.zip
}
if((Get-FileHash build-release/webview.zip).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'){throw 'Invalid WebView2 SDK'}
tar.exe -xf build-release/webview.zip -C build-release/web build/native/x64/WebView2Loader.dll LICENSE.txt
Assert-StudioStep
cmake -S . -B build-release -GNinja -DCMAKE_BUILD_TYPE=Release "-DCMAKE_PREFIX_PATH=$qt" -DBUILD_TESTING=ON
Assert-StudioStep
cmake --build build-release --target devhost build_test -j4
Assert-StudioStep
ctest --test-dir build-release --output-on-failure
Assert-StudioStep
Push-Location tauri-app
try {
    if(!$SkipInstall){npm.cmd ci --no-audit --no-fund; Assert-StudioStep}
    npm.cmd test
    Assert-StudioStep
    npm.cmd run build
    Assert-StudioStep
    if(Get-ChildItem dist/assets/native-*.js -ErrorAction SilentlyContinue){throw "Unexpected integration assets"}
    cargo test --release --locked -j5 --manifest-path src-tauri/Cargo.toml
    Assert-StudioStep
    cargo build --release --locked -j5 --manifest-path src-tauri/Cargo.toml
    Assert-StudioStep
} finally {Pop-Location}
$stage="build-release/studio-"+[guid]::NewGuid()
$data="$stage/packages/ide/data"
$dest="dist/SuperDev-$version"
New-Item -ItemType Directory -Path "$data/core","$data/licenses" -Force | Out-Null
Copy-Item "$env:CARGO_TARGET_DIR/release/superdev.exe" "$data/SuperDev.exe"
Copy-Item build-release/web/build/native/x64/WebView2Loader.dll,LICENSE,README.md,CHANGELOG.md $data
Copy-Item docs "$data/docs" -Recurse
Copy-Item build-release/devhost.exe,"$qt/bin/Qt6Core.dll","$compiler/bin/libgcc_s_seh-1.dll","$compiler/bin/libstdc++-6.dll","$compiler/bin/libwinpthread-1.dll" "$data/core"
Copy-Item devcpp_source_code/Templates,devcpp_source_code/Icons,examples $data -Recurse
Copy-Item examples/Jackpot_c.txt "$data/Templates"
Copy-Item devcpp_source_code/COPYING.txt "$data/licenses/DEVCPP-COPYING.txt"
Copy-Item build-release/web/LICENSE.txt "$data/licenses/WEBVIEW2-LICENSE.txt"
if(Test-Path "$QtRoot/Licenses"){Copy-Item "$QtRoot/Licenses" "$data/licenses/Qt" -Recurse}
node tauri-app/tests/notices.mjs "$data/licenses/ThirdParty.txt"
Assert-StudioStep

# Build archives from clean staging, never from a previously used portable app.
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Copy-Item "$data/*" $dest -Recurse -Force
tar.exe -a -cf "$dest-Portable.zip" -C $data .
Assert-StudioStep
if(!$PortableOnly){
    # This marker is exclusive to installed copies, after the portable ZIP is sealed.
    Set-Content -LiteralPath "$data/installed.flag" -Value '1' -Encoding ascii
    Copy-Item installer/setup.qss,installer/setup.qs,installer/sidebar.png $stage
    Copy-Item tauri-app/src-tauri/icons/icon.ico "$stage/superdev.ico"
    Copy-Item tauri-app/src-tauri/icons/64x64.png "$stage/window.png"
    Copy-Item installer/packages/ide/meta "$stage/packages/ide/meta" -Recurse
    $config=(Get-Content installer/config.xml -Raw).Replace('@VERSION@',$version)
    $package=(Get-Content installer/packages/ide/meta/package.xml -Raw).Replace('@VERSION@',$version)
    $config | Set-Content "$stage/config.xml" -Encoding UTF8
    $package | Set-Content "$stage/packages/ide/meta/package.xml" -Encoding UTF8
    & "$QtRoot\Tools\QtInstallerFramework\4.11\bin\binarycreator.exe" --offline-only --compression 1 -c "$stage/config.xml" -p "$stage/packages" "$dest-Setup.exe"
    Assert-StudioStep
}
$archives=@("$dest-Portable.zip")
if(!$PortableOnly){$archives+="$dest-Setup.exe"}
Get-FileHash -LiteralPath $archives -Algorithm SHA256 | ForEach-Object {
    $_.Hash.ToLowerInvariant()+"  "+[IO.Path]::GetFileName($_.Path)
} | Set-Content "$dest-SHA256.txt" -Encoding ascii
Write-Output "Built $dest/SuperDev.exe"
