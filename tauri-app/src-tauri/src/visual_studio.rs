use super::{err, path, program, Result};
use std::{
    path::{Path, PathBuf},
    process::Command,
};

pub fn scan(out: &mut Vec<String>) {
    let Some(dir) = std::env::var_os("ProgramFiles(x86)") else {
        return;
    };
    let exe = PathBuf::from(dir).join("Microsoft Visual Studio/Installer/vswhere.exe");
    let Ok(info) = program(&path(&exe))
        .args([
            "-utf8",
            "-all",
            "-products",
            "*",
            "-prerelease",
            "-property",
            "installationPath",
        ])
        .output()
    else {
        return;
    };
    for line in String::from_utf8_lossy(&info.stdout).lines() {
        let root = Path::new(line.trim().trim_start_matches('\u{feff}'));
        let msbuild = root.join("MSBuild/Current/Bin/MSBuild.exe");
        if msbuild.is_file() {
            out.push(path(&msbuild))
        }
        if let Ok(versions) = root.join("VC/Tools/MSVC").read_dir() {
            for v in versions.flatten() {
                let cl = v.path().join("bin/Hostx64/x64/cl.exe");
                if cl.is_file() {
                    out.push(path(&cl))
                }
            }
        }
    }
}
// Import the environment of the selected installation without interpolating project data into cmd.exe.
pub fn configure(cmd: &mut Command, compiler: &str) -> Result<()> {
    let Some(base) = Path::new(compiler)
        .ancestors()
        .find(|p| p.join("Common7/Tools/VsDevCmd.bat").is_file())
    else {
        return Ok(());
    };
    let result = program("cmd.exe")
        .current_dir(base.join("Common7/Tools"))
        .args([
            "/d",
            "/u",
            "/c",
            "call VsDevCmd.bat -no_logo -arch=x64 -host_arch=x64 >nul && set",
        ])
        .output()
        .map_err(err)?;
    if !result.status.success() {
        return Err("无法初始化 MSVC，请检查 Visual Studio C++ 生成工具与 Windows SDK".into());
    }
    let text = String::from_utf16_lossy(
        &result
            .stdout
            .chunks_exact(2)
            .map(|x| u16::from_le_bytes([x[0], x[1]]))
            .collect::<Vec<_>>(),
    );
    for line in text.lines() {
        if let Some((name, value)) = line.split_once('=') {
            if !name.is_empty() && !name.contains('\0') && !value.contains('\0') {
                cmd.env(name, value);
            }
        }
    }
    Ok(())
}
