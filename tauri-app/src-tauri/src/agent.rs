//! Workspace-scoped, reviewable file edits. The AI response never supplies a root.
use super::{atomic, data_root, err, path, Result};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

fn source(name: &str) -> bool {
    matches!(
        name.rsplit('.')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "h" | "hpp"
            | "cc"
            | "c"
            | "cpp"
            | "cxx"
            | "rs"
            | "py"
            | "html"
            | "htm"
            | "css"
            | "js"
            | "jsx"
            | "ts"
            | "tsx"
            | "md"
            | "txt"
            | "json"
            | "toml"
            | "cmake"
            | "rc"
            | "vue"
            | "xml"
            | "yaml"
            | "yml"
    )
}
fn allowed(part: &str) -> bool {
    !part.is_empty()
        && !part.starts_with('.')
        && !part.ends_with([' ', '.'])
        && !part.contains([':', '\\', '*', '?', '"', '<', '>', '|'])
        && !part.chars().any(char::is_control)
        && !matches!(
            part.to_lowercase().as_str(),
            "node_modules" | "target" | "dist" | "build" | "config" | "vendor"
        )
}
fn linked(meta: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        meta.file_attributes() & 0x400 != 0
    }
    #[cfg(not(windows))]
    {
        meta.is_symlink()
    }
}
fn target(root: &Path, name: &str) -> Result<PathBuf> {
    if !source(name) || !name.split('/').all(allowed) {
        return Err("不支持该文件或路径".into());
    }
    let mut dest = root.to_path_buf();
    for part in name.split('/') {
        dest.push(part);
        match fs::symlink_metadata(&dest) {
            Ok(meta) if linked(&meta) => return Err("不允许通过链接读写".into()),
            Ok(_) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(e) => return Err(err(e)),
        }
    }
    let parent = dest
        .parent()
        .ok_or("缺少父目录")?
        .canonicalize()
        .map_err(err)?;
    if !parent.starts_with(root) {
        return Err("文件在工作区之外".into());
    }
    Ok(dest)
}
fn snapshot(dest: &Path) -> Result<Option<String>> {
    match fs::metadata(dest) {
        Ok(m) if m.len() > 200_000 || !m.is_file() => Err("仅支持 200 KB 以内的文本文件".into()),
        Ok(_) => {
            let text = fs::read_to_string(dest).map_err(|_| "请先将文件转换成 UTF-8")?;
            if text.contains('\0') {
                return Err("不是纯文本文件".into());
            }
            Ok(Some(text))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(err(e)),
    }
}
fn list(root: &Path) -> Result<Value> {
    let mut files = vec![];
    let mut stack = vec![root.to_path_buf()];
    let mut count = 0;
    while let Some(dir) = stack.pop() {
        if count >= 200 || files.len() >= 800 {
            break;
        }
        count += 1;
        for e in dir.read_dir().map_err(err)?.flatten() {
            if files.len() >= 800 {
                break;
            }
            let file = e.path();
            let name = e.file_name().to_string_lossy().into_owned();
            if !allowed(&name) {
                continue;
            }
            let Ok(m) = fs::symlink_metadata(&file) else {
                continue;
            };
            if linked(&m) {
                continue;
            }
            if m.is_dir() {
                if stack.len() < 200 {
                    stack.push(file)
                }
            } else if source(&name) && m.is_file() && m.len() <= 200_000 {
                files.push(path(file.strip_prefix(root).map_err(err)?))
            }
        }
    }
    files.sort();
    Ok(json!(files))
}
pub fn handle(a: &Value) -> Result<Value> {
    let root = Path::new(a["root"].as_str().ok_or("请先打开工作区")?);
    if !root.is_absolute() || !root.is_dir() {
        return Err("无效工作区".into());
    }
    let root = root.canonicalize().map_err(err)?;
    if a["mode"] == "list" {
        return list(&root);
    }
    let name = a["name"].as_str().ok_or("缺少文件名")?;
    let dest = target(&root, name)?;
    if a["mode"] == "exists" {
        return dest.try_exists().map(|v| json!(v)).map_err(err);
    }
    let current = snapshot(&dest)?;
    if a["mode"] == "read" {
        return Ok(json!(current));
    }
    if a["mode"] != "write" || a.get("before") != Some(&json!(current)) {
        return Err("文件已改变，请重新生成建议".into());
    }
    let text = a["text"].as_str().ok_or("无效文件内容")?;
    if text.len() > 200_000 || text.contains('\0') {
        return Err("内容超限或不是文本".into());
    }
    if let Some(old) = current {
        let dir = data_root().join("config/backups");
        fs::create_dir_all(&dir).map_err(err)?;
        let mut backup = tempfile::Builder::new()
            .prefix("agent-")
            .suffix(&format!(
                "-{}.bak",
                dest.file_name().unwrap().to_string_lossy()
            ))
            .tempfile_in(dir)
            .map_err(err)?;
        backup.write_all(old.as_bytes()).map_err(err)?;
        let (_, saved) = backup.keep().map_err(err)?;
        atomic(&dest, text.as_bytes())?;
        return Ok(json!(path(&saved)));
    }
    let mut tmp = tempfile::NamedTempFile::new_in(dest.parent().unwrap()).map_err(err)?;
    tmp.write_all(text.as_bytes()).map_err(err)?;
    tmp.persist_noclobber(&dest).map_err(err)?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn scope_and_conflicts() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        for name in [
            "../outside.cpp",
            "x/../bad.py",
            "C:/file.cpp",
            "/tmp/x.c",
            ".git/a.cpp",
            "dir\\x.py",
            "password.env",
            "file.py:ads.txt",
        ] {
            assert!(target(&root, name).is_err())
        }
        let mut req =
            json!({"root":root,"mode":"write","name":"main.cpp","before":null,"text":"first"});
        handle(&req).unwrap();
        req["text"] = json!("second");
        assert!(handle(&req).is_err());
        assert_eq!(fs::read_to_string(root.join("main.cpp")).unwrap(), "first");
    }
}
