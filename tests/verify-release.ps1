param([string]$QtRoot='H:/Qt',[string]$Python='C:/Python314/python.exe')
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$run="$pwd/build-release/check-"+[guid]::NewGuid()
$out="$run/StudioTest"
New-Item -ItemType Directory -Path "$out/core" -Force | Out-Null
if(!$env:CARGO_TARGET_DIR){$env:CARGO_TARGET_DIR="$env:LOCALAPPDATA\SuperDevCargo03"}
Copy-Item "$env:CARGO_TARGET_DIR/release/superdev.exe" "$out/SuperDev.exe"
Copy-Item build-release/web/build/native/x64/WebView2Loader.dll $out
$bin="$QtRoot/Tools/mingw1510_64/bin"
Copy-Item build-release/devhost.exe,"$QtRoot/6.12.1/mingw_64/bin/Qt6Core.dll","$bin/libgcc_s_seh-1.dll","$bin/libwinpthread-1.dll","$bin/libstdc++-6.dll" "$out/core"
Copy-Item devcpp_source_code/Templates,devcpp_source_code/Icons,examples $out -Recurse
Copy-Item examples/Jackpot_c.txt "$out/Templates"
Copy-Item examples/sum.cpp "$out/main.cpp"
Copy-Item devcpp_source_code/Source/Tests/Project/TestProject.dev "$out/sum.dev"
'print(input("\033[31mCOLOR\033[0m> "))' | Set-Content "$out/ansi.py" -Encoding ascii
'<h1>Preview</h1>' | Set-Content "$out/web.html" -Encoding ascii
'int answer();' | Set-Content "$out/agent-demo.cpp" -Encoding ascii
@'
cmake_minimum_required(VERSION 3.21)
project(Fixture LANGUAGES CXX)
add_executable(cmakeSum main.cpp)
'@ | Set-Content "$out/CMakeLists.txt" -Encoding ascii
New-Item -ItemType Directory "$out/Make Demo","$out/CMake Demo","$out/VS Demo","$out/Py Demo" | Out-Null
'int main(){return 0;}' | Set-Content "$out/Make Demo/main.cpp","$out/CMake Demo/main.cpp" -Encoding ascii
"all:`n`tg++ main.cpp -o demo.exe" | Set-Content "$out/Make Demo/Makefile.win" -Encoding ascii
Copy-Item "$out/CMakeLists.txt" "$out/CMake Demo/CMakeList.txt"
'' | Set-Content "$out/Py Demo/requirements.txt" -Encoding ascii
'print("py fixture")' | Set-Content "$out/Py Demo/main.py" -Encoding ascii
@'
Microsoft Visual Studio Solution File, Format Version 12.00
# Visual Studio Version 17
Project("{8BC9CEB8-8B4A-11D0-8D11-00A0C91BC942}") = "Fixture", "Fixture.vcxproj", "{8C253BAE-35AA-4ED0-A976-FBD7CF97A4E6}"
EndProject
Global
    GlobalSection(SolutionConfigurationPlatforms) = preSolution
        Debug|x64 = Debug|x64
    EndGlobalSection
    GlobalSection(ProjectConfigurationPlatforms) = postSolution
        {8C253BAE-35AA-4ED0-A976-FBD7CF97A4E6}.Debug|x64.ActiveCfg = Debug|x64
        {8C253BAE-35AA-4ED0-A976-FBD7CF97A4E6}.Debug|x64.Build.0 = Debug|x64
    EndGlobalSection
EndGlobal
'@ | Set-Content "$out/VS Demo/Fixture.sln" -Encoding ascii
@'
<Project xmlns="http://schemas.microsoft.com/developer/msbuild/2003" DefaultTargets="Build">
 <Target Name="Build"><WriteLinesToFile File="built.txt" Lines="$(Configuration)|$(Platform)" Overwrite="true"/></Target>
</Project>
'@ | Set-Content "$out/VS Demo/Fixture.vcxproj" -Encoding ascii
$env:WEBVIEW2_USER_DATA_FOLDER="$out/web-test"
$env:SUPERDEV_AI_KEY=''
$env:Path="$QtRoot/Tools/CMake_64/bin;$bin;$env:Path"
New-Item -ItemType Directory "$out/config" | Out-Null
@{compiler="$bin/g++.exe";python=$Python;guided=$true} | ConvertTo-Json | Set-Content "$out/config/studio.json" -Encoding utf8NoBOM
$fixture=Start-Process node -ArgumentList 'tauri-app/tests/ai-fixture.mjs' -WindowStyle Hidden -PassThru
Write-Output $out
$out | Set-Content build-release/last-check.txt
try {
 $app=Start-Process "$out/SuperDev.exe" -WindowStyle Hidden -PassThru
 for($i=0;$i -lt 110;$i++){
   Start-Sleep 1
   if($app.HasExited){throw 'Application exited early'}
   if(Test-Path "$out/results.json"){
      $r=Get-Content "$out/results.json" -Raw | ConvertFrom-Json
      if($r.done){break}
   }
 }
 $r|ConvertTo-Json -Depth 6
 if($r.folders -ne 'ok' -or $r.explorer -ne 'ok' -or $r.preferences -ne 'ok' -or $r.preview[1] -notmatch 'Preview'){throw 'Workspace checks failed'}
 if(!$r.closePrompt){throw "Close prompt was not restored"}
 if(!$r.done -or $r.gallery -ne 28 -or $r.templates -ne 15 -or !$r.sample.Contains('样例通过') -or !$r.F11.Contains('sum=43') -or !$r.gdb.Contains('hit Breakpoint') -or $r.python.fg -ne 1 -or $r.CMake[1] -notmatch 'Built target' -or $r.window -ne 'ok' -or $r.powershell -ne 'ok' -or $r.inline -ne 'return 42;' -or $r.agent[0] -notmatch 'return 42' -or $r.agent[1] -notmatch 'answer'){throw "Native checks failed"}
} finally {
 if($app -and !$app.HasExited){Stop-Process -Id $app.Id}
 if(!$fixture.HasExited){Stop-Process -Id $fixture.Id}
}
