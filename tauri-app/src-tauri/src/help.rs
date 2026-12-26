use super::{curl, err, Result};
use serde_json::{json, Value};

pub fn releases(source: &str) -> Result<Value> {
    let url = match source {
        "GitHub" => "https://api.github.com/repos/Sean537/SuperDev/releases?per_page=100",
        "Gitee" => "https://gitee.com/api/v5/repos/sean537/SuperDev/releases?per_page=100",
        _ => return Err("未知更新源".into()),
    };
    let result = curl(url)
        .args(["--max-time", "14", "--max-filesize", "4194304"])
        .output()
        .map_err(err)?;
    if !result.status.success() {
        return Err(String::from_utf8_lossy(&result.stderr).trim().into());
    }
    let list: Vec<Value> = serde_json::from_slice(&result.stdout).map_err(err)?;
    Ok(json!(list
        .iter()
        .filter(|r| r["draft"] != true && r["prerelease"] != true)
        .filter_map(|r| r["tag_name"].as_str())
        .collect::<Vec<_>>()))
}

pub fn open(key: &str) -> Result<Value> {
    let url = match key {
        "issues" => "https://github.com/Sean537/SuperDev/issues",
        "github" => "https://github.com/Sean537/SuperDev",
        "gitee" => "https://gitee.com/sean537/SuperDev",
        "GitHub" => "https://github.com/Sean537/SuperDev/releases",
        "Gitee" => "https://gitee.com/sean537/SuperDev/releases",
        "profile" => "https://github.com/Sean537",
        "site" => "https://www.ithink537.top/",
        "bili" => "https://search.bilibili.com/upuser?keyword=山地奥斯卡537",
        "email" => "mailto:wushaoquan666@outlook.com",
        _ => return Err("未知帮助链接".into()),
    };
    #[cfg(windows)]
    {
        #[link(name = "shell32")]
        extern "system" {
            fn ShellExecuteW(
                hwnd: isize,
                verb: *const u16,
                file: *const u16,
                params: *const u16,
                dir: *const u16,
                show: i32,
            ) -> isize;
        }
        let wide: Vec<_> = url.encode_utf16().chain([0]).collect();
        let null = std::ptr::null();
        // SAFETY: the URI is fixed above and the null-terminated buffer lives through ShellExecuteW.
        if unsafe { ShellExecuteW(0, null, wide.as_ptr(), null, null, 1) } <= 32 {
            return Err("无法打开链接，请检查默认应用".into());
        }
    }
    #[cfg(not(windows))]
    super::program(if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    })
    .arg(url)
    .spawn()
    .map_err(err)?;
    Ok(Value::Null)
}
