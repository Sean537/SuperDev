#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod agent;
mod assistant;
mod help;
mod language;
#[cfg(windows)]
mod visual_studio;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn home() -> PathBuf {
    std::env::current_exe().unwrap().parent().unwrap().into()
}
// Only the installer adds this marker. Portable distributions stay self-contained.
fn data_root_for(app: &Path, local: Option<PathBuf>) -> PathBuf {
    if app.join("installed.flag").is_file() {
        if let Some(base) = local.filter(|v| v.is_absolute()) {
            return base.join("Super Dev");
        }
    }
    app.to_owned()
}
fn data_root() -> PathBuf {
    data_root_for(&home(), std::env::var_os("LOCALAPPDATA").map(PathBuf::from))
}
fn config() -> PathBuf {
    data_root().join("config").join("studio.json")
}
#[test]
fn installed_and_portable_data_are_separate() {
    let app = tempfile::tempdir().unwrap();
    let local = tempfile::tempdir().unwrap();
    let path = || data_root_for(app.path(), Some(local.path().to_owned()));
    assert_eq!(path(), app.path());
    fs::write(app.path().join("installed.flag"), b"1").unwrap();
    assert_eq!(path(), local.path().join("Super Dev"));
    assert_eq!(data_root_for(app.path(), None), app.path());
}
fn path(p: &Path) -> String {
    p.to_string_lossy().replace('\\', "/")
}
fn program(tool: &str) -> Command {
    let mut c = Command::new(tool);
    c.env_remove("SUPERDEV_AI_KEY")
        .env_remove("WEBVIEW2_USER_DATA_FOLDER");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c
}
fn with_bin(dir: &str) -> String {
    let mut list = vec![];
    if !dir.is_empty() {
        list.push(PathBuf::from(dir));
    }
    list.extend(std::env::split_paths(
        &std::env::var_os("PATH").unwrap_or_default(),
    ));
    std::env::join_paths(list)
        .unwrap_or_default()
        .to_string_lossy()
        .into()
}
fn detect(dir: &Path, out: &mut Vec<String>) {
    for name in [
        "g++",
        "clang++",
        "gcc",
        "python",
        "python3",
        "git",
        "cmake",
        "qmake",
        "clangd",
        "gdb",
        "node",
        "clang-format",
        "cl",
        "MSBuild",
        "mingw32-make",
        "make",
        "docker",
    ] {
        let p = dir.join(format!("{}{}", name, std::env::consts::EXE_SUFFIX));
        let s = path(&p);
        if p.is_file() && !s.contains("WindowsApps") && !out.contains(&s) {
            out.push(s);
        }
    }
}
fn scan() -> Vec<String> {
    let mut out = vec![];
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        detect(&dir, &mut out);
    }
    for d in [
        home().join("compilers"),
        data_root().join("tools"),
        "H:/Qt/Tools".into(),
        "C:/Qt/Tools".into(),
    ] {
        if let Ok(entries) = d.read_dir() {
            for entry in entries.flatten() {
                let root = entry.path();
                for sub in ["bin", "mingw64/bin", "QtCreator/bin/clang/bin", "cmd", ""] {
                    detect(&root.join(sub), &mut out);
                }
            }
        }
    }
    for dir in [
        "H:/Qt/Tools/QtCreator/bin/clang/bin",
        "H:/Qt/Tools/CMake_64/bin",
        "C:/Program Files/Git/cmd",
        "C:/msys64/ucrt64/bin",
        "C:/Program Files/LLVM/bin",
    ] {
        detect(Path::new(dir), &mut out);
    }
    #[cfg(windows)]
    visual_studio::scan(&mut out);
    out
}
fn atomic(p: &Path, data: &[u8]) -> Result<()> {
    let parent = p.parent().ok_or("Invalid path")?;
    let mut tmp = tempfile::NamedTempFile::new_in(parent).map_err(err)?;
    tmp.write_all(data).map_err(err)?;
    if let Ok(meta) = fs::metadata(p) {
        tmp.as_file()
            .set_permissions(meta.permissions())
            .map_err(err)?;
    }
    tmp.persist(p).map_err(err)?;
    Ok(())
}
fn curl(url: &str) -> Command {
    let mut cmd = program("curl");
    cmd.args([
        "-q",
        "-fsSL",
        "--proto",
        "=https",
        "--proto-redir",
        "=https",
        "--connect-timeout",
        "15",
        "--max-time",
        "600",
        "--user-agent",
        concat!("SuperDev-IDE/", env!("CARGO_PKG_VERSION")),
    ]);
    #[cfg(windows)]
    cmd.arg("--ssl-revoke-best-effort");
    cmd.arg(url);
    cmd
}
fn output(cmd: &mut Command, input: &str) -> Result<Value> {
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    if !input.is_empty() {
        let mut writer = child.stdin.take().unwrap();
        let bytes = input.as_bytes().to_vec();
        std::thread::spawn(move || {
            let _ = writer.write_all(&bytes);
        });
    }
    let o = child.wait_with_output().map_err(err)?;
    Ok(
        json!({"code":o.status.code().unwrap_or(-1),"out":String::from_utf8_lossy(&o.stdout),"error":String::from_utf8_lossy(&o.stderr)}),
    )
}
fn install(app: &tauri::AppHandle, id: &str, url: &str, hash: &str) -> Result<Value> {
    let allowed = [
        "https://github.com/brechtsanders/winlibs_mingw/releases/download/",
        "https://github.com/mstorsjo/llvm-mingw/releases/download/",
        "https://github.com/Kitware/CMake/releases/download/",
        "https://github.com/git-for-windows/git/releases/download/",
        "https://download.qt.io/official_releases/",
        "https://www.python.org/ftp/python/",
        "https://nodejs.org/dist/",
        "https://desktop.docker.com/win/main/amd64/",
        "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js",
    ];
    if !allowed.iter().any(|prefix| url.starts_with(prefix))
        || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
        || id.is_empty()
    {
        return Err("Unknown download".into());
    }
    let dir = data_root().join("tools");
    fs::create_dir_all(&dir).map_err(err)?;
    let tmp = tempfile::tempdir_in(&dir).map_err(err)?;
    let name = url.rsplit('/').next().unwrap().replace("%20", " ");
    let filename = name.as_str();
    let vue = url == "https://cdn.jsdelivr.net/npm/vue@3.5.13/dist/vue.global.prod.js"
        && !hash.is_empty();
    if filename.contains(['\\', ':'])
        || (!filename.ends_with(".zip") && !filename.ends_with(".exe") && !vue)
    {
        return Err("Unsupported download".into());
    }
    let target = tmp.path().join(filename);
    let mut child = curl(url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(err)?;
    let mut data = child.stdout.take().unwrap();
    let mut f = fs::File::create(&target).map_err(err)?;
    let mut sha = Sha256::new();
    let mut buf = [0; 65536];
    let mut size = 0;
    let mut last = 0;
    loop {
        let n = data.read(&mut buf).map_err(err)?;
        if n == 0 {
            break;
        }
        sha.update(&buf[..n]);
        f.write_all(&buf[..n]).map_err(err)?;
        size += n;
        if size - last > 1048576 {
            last = size;
            let _ = app.emit_to("main", "download", json!({"id":id,"size":size}));
        }
    }
    drop(f);
    let o = child.wait_with_output().map_err(err)?;
    if !o.status.success() {
        return Err(String::from_utf8_lossy(&o.stderr).into());
    }
    let digest = format!("{:x}", sha.finalize());
    if !hash.is_empty() && digest != hash {
        return Err("SHA-256 mismatch".into());
    }
    let dest = dir.join(id);
    if dest.exists() {
        return Err(format!("目录已存在 {}", path(&dest)));
    }
    if filename.ends_with(".zip") && !hash.is_empty() {
        let extracted = tmp.path().join("extracted");
        fs::create_dir(&extracted).map_err(err)?;
        if !program("tar")
            .arg("-xf")
            .arg(&target)
            .arg("-C")
            .arg(&extracted)
            .status()
            .map_err(err)?
            .success()
        {
            return Err("无法解压".into());
        }
        let entries: Vec<_> = extracted.read_dir().map_err(err)?.flatten().collect();
        let root = if entries.len() == 1 && entries[0].path().is_dir() {
            entries[0].path()
        } else {
            extracted
        };
        fs::rename(root, &dest).map_err(err)?;
    } else {
        fs::create_dir(&dest).map_err(err)?;
        fs::rename(target, dest.join(filename)).map_err(err)?;
    }
    Ok(json!({"path":path(&dest),"sha":digest,"tools":scan()}))
}
fn handle(app: tauri::AppHandle, op: String, a: Value) -> Result<Value> {
    let s = |k: &str| a[k].as_str().unwrap_or("");
    let p = Path::new(s("path"));
    let args: Vec<String> = serde_json::from_value(a["args"].clone()).unwrap_or_default();
    match op.as_str() {
        "init" => {
            fs::create_dir_all(data_root().join("config")).map_err(err)?;
            let prefs: Value = fs::read(config())
                .ok()
                .and_then(|b| serde_json::from_slice(&b).ok())
                .unwrap_or(json!({}));
            Ok(
                json!({"endpoint":assistant::endpoint(),"model":assistant::model(),"home":path(&home()),"dataRoot":path(&data_root()),"prefs":prefs,"tools":scan(),"args":std::env::args().skip(1).filter(|f|Path::new(f).exists()).collect::<Vec<_>>()}),
            )
        }
        "helpLink" => help::open(s("key")),
        "releases" => help::releases(s("source")),
        "agent" => agent::handle(&a),
        "suggest" => assistant::suggest(&a),
        "semantic" => language::query(a.clone()),
        "scan" => Ok(json!(scan())),
        #[cfg(windows)]
        "external" => {
            use std::os::windows::process::CommandExt;
            let mut cmd = program(s("tool"));
            cmd.args(args)
                .env("PATH", with_bin(s("bin")))
                .current_dir(s("cwd"))
                .creation_flags(0x10);
            cmd.spawn().map_err(err)?;
            Ok(Value::Null)
        }
        "fonts" => {
            #[cfg(windows)]
          let output=program("powershell.exe").args(["-NoProfile","-NonInteractive","-Command","[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object {$_.Name}"]).output().map_err(err)?;
            #[cfg(not(windows))]
            let output = program("fc-list")
                .args(["--format=%{family[0]}\\n"])
                .output()
                .map_err(err)?;
            if !output.status.success() {
                return Err("无法枚举系统字体".into());
            }
            Ok(json!(String::from_utf8_lossy(&output.stdout)
                .lines()
                .filter(|v| !v.is_empty())
                .collect::<std::collections::BTreeSet<_>>()))
        }
        "exportPrefs" => {
            if !s("path").to_lowercase().ends_with(".zip") {
                return Err("请选择 ZIP 文件".into());
            }
            let bytes: Vec<u8> = serde_json::from_value(a["bytes"].clone()).map_err(err)?;
            atomic(p, &bytes)?;
            Ok(Value::Null)
        }
        "importPrefs" => {
            if fs::metadata(p).map_err(err)?.len() > 8_000_000 {
                return Err("设置压缩包超过 8 MB".into());
            }
            Ok(json!(fs::read(p).map_err(err)?))
        }
        "prefs" => {
            atomic(&config(), &serde_json::to_vec_pretty(&a).map_err(err)?)?;
            Ok(Value::Null)
        }
        "pick" => {
            let mut d = rfd::FileDialog::new();
            if !s("name").is_empty() {
                d = d.set_file_name(s("name"));
            }
            if p.is_dir() {
                d = d.set_directory(p);
            }
            let selected = match s("kind") {
                "folder" => d.pick_folder(),
                "save" => d.save_file(),
                _ => d.pick_file(),
            };
            Ok(json!(selected.map(|v| path(&v))))
        }
        "list" => {
            let mut items = vec![];
            for e in p.read_dir().map_err(err)?.flatten() {
                let file = e.path();
                let n = e.file_name().to_string_lossy().into_owned();
                if n == ".git" || n == ".superdev" {
                    continue;
                }
                items.push(json!({"name":n,"path":path(&file),"dir":file.is_dir()}));
            }
            Ok(json!(items))
        }
        "read" => {
            let bytes = fs::read(p).map_err(err)?;
            let bom = bytes.starts_with(&[239, 187, 191]);
            let (text, encoding) = match std::str::from_utf8(&bytes) {
                Ok(st) => (st.trim_start_matches('\u{feff}').to_string(), "UTF-8"),
                Err(_) => {
                    let (st, _, errors) = encoding_rs::GB18030.decode(&bytes);
                    if errors {
                        return Err("无法解码文件".into());
                    }
                    (st.into_owned(), "GB18030")
                }
            };
            if text.contains('\0') {
                return Err("不是纯文本文件".into());
            }
            Ok(json!({"text":text,"bom":bom,"encoding":encoding,"crlf":text.contains("\r\n")}))
        }
        "save" => {
            if a["backup"] == true && p.exists() {
                let mut copy = p.as_os_str().to_owned();
                copy.push(".pre-utf8.bak");
                if !Path::new(&copy).exists() {
                    fs::copy(p, &copy).map_err(err)?;
                }
            }
            atomic(p, s("text").as_bytes())?;
            Ok(Value::Null)
        }
        "ensureDebugDir" => {
            fs::create_dir_all(p.join(".superdev")).map_err(err)?;
            Ok(Value::Null)
        }
        "deleteFile" => {
            if !fs::symlink_metadata(p).map_err(err)?.is_file() {
                return Err("仅允许删除普通文件".into());
            }
            let dir = data_root().join("config/deleted");
            fs::create_dir_all(&dir).map_err(err)?;
            let archive = tempfile::Builder::new()
                .prefix("deleted-")
                .tempdir_in(&dir)
                .map_err(err)?;
            let target = archive.path().join(p.file_name().ok_or("无效名称")?);
            fs::copy(p, &target).map_err(err)?;
            let _ = archive.keep();
            fs::remove_file(p).map_err(err)?;
            Ok(json!(path(&target)))
        }
        "mkdir" => {
            fs::create_dir(p).map_err(err)?;
            Ok(Value::Null)
        }
        "copy" => {
            let dest = Path::new(s("dest"));
            if dest.exists() {
                return Err("已存在同名文件".into());
            }
            fs::copy(p, dest).map_err(err)?;
            Ok(Value::Null)
        }
        "rename" => {
            if Path::new(s("dest")).exists() {
                return Err("已存在同名文件".into());
            }
            fs::rename(p, s("dest")).map_err(err)?;
            Ok(Value::Null)
        }
        "port" => Ok(json!(std::net::TcpListener::bind("127.0.0.1:0")
            .map_err(err)?
            .local_addr()
            .map_err(err)?
            .port())),
        "exists" => Ok(json!(p.is_file())),
        "isDir" => Ok(json!(p.is_dir())),
        "cmakeAlias" => {
            let source = p.join("CMakeList.txt");
            let dest = p.join("CMakeLists.txt");
            if !source.is_file() {
                return Err("找不到 CMakeList.txt".into());
            }
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(dest)
                .map_err(err)?;
            file.write_all(b"cmake_minimum_required(VERSION 3.16)\nproject(SuperDev LANGUAGES NONE)\ninclude(\"${CMAKE_CURRENT_LIST_DIR}/CMakeList.txt\")\n")
                .map_err(err)?;
            Ok(Value::Null)
        }
        "exec" | "project" => {
            let mut cmd = if op == "project" {
                program(&path(
                    &home()
                        .join("core")
                        .join(format!("devhost{}", std::env::consts::EXE_SUFFIX)),
                ))
            } else {
                program(s("tool"))
            };
            if !s("cwd").is_empty() {
                cmd.current_dir(s("cwd"));
            }
            cmd.env("PATH", with_bin(s("bin"))).args(args);
            #[cfg(windows)]
            if !s("msvc").is_empty() {
                visual_studio::configure(&mut cmd, s("msvc"))?;
            }
            let result = output(&mut cmd, s("input"))?;
            if op == "exec" {
                return Ok(result);
            }
            let data: Value = serde_json::from_str(result["out"].as_str().unwrap_or(""))
                .map_err(|e| format!("{e} {}", result["error"]))?;
            if data["error"] != "" {
                return Err(data["error"].as_str().unwrap_or("Dev error").into());
            }
            Ok(data)
        }
        "luogu" | "problemList" => {
            let listing = op == "problemList";
            let id = s("id");
            let mut url = tauri::Url::parse("https://www.luogu.com.cn/problem/").map_err(err)?;
            if listing {
                url.set_path("/problem/list");
                let page = a["page"].as_u64().unwrap_or(1).clamp(1, 100000);
                url.query_pairs_mut().append_pair("page", &page.to_string());
                if !s("keyword").is_empty() {
                    url.query_pairs_mut().append_pair("keyword", s("keyword"));
                }
            } else {
                if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    return Err("题号无效".into());
                }
                url.set_path(&format!("/problem/{id}"));
            }
            let page = curl(url.as_str()).output().map_err(err)?;
            if !page.status.success() {
                return Err(String::from_utf8_lossy(&page.stderr).into());
            }
            let html = String::from_utf8_lossy(&page.stdout);
            let block = html
                .split("id=\"lentille-context\"")
                .nth(1)
                .and_then(|v| v.split_once('>'))
                .and_then(|(_, v)| v.split("</script>").next())
                .ok_or("没有找到公开题面")?;
            let raw: Value = serde_json::from_str(block).map_err(err)?;
            if listing {
                let list = &raw["data"]["problems"];
                let rows:Vec<_>=list["result"].as_array().ok_or("无法读取题库，请稍后重试")?.iter().map(|p|json!({"pid":p["pid"],"name":p["name"],"difficulty":p["difficulty"],"accepted":p["totalAccepted"],"submitted":p["totalSubmit"]})).collect();
                Ok(json!({"count":list["count"],"perPage":list["perPage"],"rows":rows}))
            } else if raw["data"]["problem"].is_object() {
                Ok(raw["data"]["problem"].clone())
            } else {
                Err("找不到该题目".into())
            }
        }
        "localWeb" => {
            let url = tauri::Url::parse(s("url")).map_err(err)?;
            if url.scheme() != "http" || url.host_str() != Some("127.0.0.1") || url.port().is_none()
            {
                return Err("仅支持本机预览".into());
            }
            if let Some(w) = app.get_webview_window("preview") {
                w.navigate(url).map_err(err)?;
                w.set_focus().map_err(err)?;
            } else {
                let w = tauri::WebviewWindowBuilder::new(
                    &app,
                    "preview",
                    tauri::WebviewUrl::External(url),
                )
                .title("本地网页 · Super Dev")
                .inner_size(1100., 780.)
                .build()
                .map_err(err)?;
                configure_webview(&w).map_err(err)?;
            }
            Ok(Value::Null)
        }
        "website" => {
            if !s("url").starts_with("https://www.luogu.com.cn/") {
                return Err("Unsupported site".into());
            }
            let url = tauri::Url::parse(s("url")).map_err(err)?;
            if let Some(w) = app.get_webview_window("luogu") {
                w.navigate(url).map_err(err)?;
                w.set_focus().map_err(err)?;
            } else {
                let window = tauri::WebviewWindowBuilder::new(
                    &app,
                    "luogu",
                    tauri::WebviewUrl::External(url),
                )
                .title("洛谷 · Super Dev")
                .inner_size(1100., 780.)
                .build()
                .map_err(err)?;
                configure_webview(&window).map_err(err)?;
            }
            Ok(Value::Null)
        }
        "download" => install(&app, s("id"), s("url"), s("hash")),
        "reveal" => {
            #[cfg(windows)]
            let mut cmd = program("explorer.exe");
            #[cfg(target_os = "macos")]
            let mut cmd = program("open");
            #[cfg(all(unix, not(target_os = "macos")))]
            let mut cmd = program("xdg-open");
            if p.is_dir() {
                #[cfg(windows)]
                cmd.arg(p.as_os_str().to_string_lossy().replace('/', "\\"));
                #[cfg(not(windows))]
                cmd.arg(p);
                cmd.spawn().map_err(err)?;
            }
            Ok(Value::Null)
        }
        _ => Err("Unknown operation".into()),
    }
}
// The separate website window is never a client of desktop services.
fn require_workspace(window: &tauri::WebviewWindow) -> Result<()> {
    if window.label() != "main" {
        return Err("仅允许工作台调用本地服务".into());
    }
    Ok(())
}
#[tauri::command]
async fn dispatch(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    op: String,
    a: Value,
) -> Result<Value> {
    require_workspace(&window)?;
    tauri::async_runtime::spawn_blocking(move || handle(app, op, a))
        .await
        .map_err(err)?
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    generation: u64,
}
impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.killer.kill();
    }
}
type Sessions = Arc<Mutex<HashMap<String, Session>>>;
#[tauri::command]
fn terminal(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
    state: tauri::State<Sessions>,
    id: String,
    op: String,
    a: Value,
) -> Result<()> {
    let s = |k: &str| a[k].as_str().unwrap_or("");
    require_workspace(&window)?;
    let size = PtySize {
        rows: a["rows"].as_u64().unwrap_or(25) as u16,
        cols: a["cols"].as_u64().unwrap_or(100) as u16,
        pixel_width: 0,
        pixel_height: 0,
    };
    let mut sessions = state.lock().map_err(err)?;
    match op.as_str() {
        "stop" => {
            sessions.remove(&id);
        }
        "write" => {
            if let Some(t) = sessions.get_mut(&id) {
                t.writer.write_all(s("data").as_bytes()).map_err(err)?;
                t.writer.flush().map_err(err)?;
            }
        }
        "resize" => {
            if let Some(t) = sessions.get_mut(&id) {
                t.master.resize(size).map_err(err)?;
            }
        }
        "start" => {
            sessions.remove(&id);
            let pair = native_pty_system().openpty(size).map_err(err)?;
            let mut cmd = CommandBuilder::new(s("tool"));
            cmd.args(serde_json::from_value::<Vec<String>>(a["args"].clone()).unwrap_or_default());
            if !s("cwd").is_empty() {
                cmd.cwd(s("cwd"));
            }
            cmd.env("PATH", with_bin(s("bin")));
            cmd.env("TERM", "xterm-256color");
            cmd.env_remove("SUPERDEV_AI_KEY");
            cmd.env_remove("WEBVIEW2_USER_DATA_FOLDER");
            let mut child = pair.slave.spawn_command(cmd).map_err(err)?;
            drop(pair.slave);
            let mut reader = pair.master.try_clone_reader().map_err(err)?;
            let writer = pair.master.take_writer().map_err(err)?;
            let generation = a["generation"].as_u64().unwrap_or(0);
            sessions.insert(
                id.clone(),
                Session {
                    master: pair.master,
                    writer,
                    killer: child.clone_killer(),
                    generation,
                },
            );
            let sender = app.clone();
            let tag = id.clone();
            let (drained, output_done) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let mut bytes = [0u8; 8192];
                while let Ok(n) = reader.read(&mut bytes) {
                    if n == 0 {
                        break;
                    }
                    if sender
                        .emit_to(
                            "main",
                            "pty",
                            json!({"id":tag,"generation":generation,"data":&bytes[..n]}),
                        )
                        .is_err()
                    {
                        break;
                    }
                }
                let _ = drained.send(());
            });
            let state = state.inner().clone();
            std::thread::spawn(move || {
                let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
                if let Ok(mut map) = state.lock() {
                    if map.get(&id).is_some_and(|s| s.generation == generation) {
                        map.remove(&id);
                    }
                }
                // Drain trailing output before the UI prints the exit status.
                let _ = output_done.recv_timeout(std::time::Duration::from_millis(400));
                let _ = app.emit_to(
                    "main",
                    "ended",
                    json!({"id":id,"generation":generation,"code":code}),
                );
            });
        }
        _ => return Err("Unknown terminal command".into()),
    }
    Ok(())
}
#[tauri::command]
async fn test_case(
    window: tauri::WebviewWindow,
    tool: String,
    args: Vec<String>,
    cwd: String,
    bin: String,
    input: String,
) -> Result<Value> {
    require_workspace(&window)?;
    tauri::async_runtime::spawn_blocking(move||{
        let mut cmd=program(&tool);
        cmd.current_dir(cwd).env("PATH",with_bin(&bin)).args(args);
        let mut proc=cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(err)?;
        let mut writer=proc.stdin.take().unwrap();
        std::thread::spawn(move||{let _=writer.write_all(input.as_bytes());});
        let stdout=proc.stdout.take().unwrap();let stderr=proc.stderr.take().unwrap();
        let read=|mut stream:Box<dyn Read+Send>|std::thread::spawn(move||{
            let mut b=vec![];let _=stream.by_ref().take(1048577).read_to_end(&mut b);String::from_utf8_lossy(&b).into_owned()
        });
        let out=read(Box::new(stdout));let errors=read(Box::new(stderr));
        let now=std::time::Instant::now();
        loop{
            if let Some(status)=proc.try_wait().map_err(err)?{
                let text=out.join().unwrap_or_default();
                if text.len()>1048576{return Err("输出超限".into());}
                return Ok(json!({"code":status.code().unwrap_or(1),"out":text,"error":errors.join().unwrap_or_default()}))
            }
            if now.elapsed().as_secs()>=5{let _=proc.kill();let _=proc.wait();return Err("超过 5 秒时限".into());}
            std::thread::sleep(std::time::Duration::from_millis(15));
        }
    }).await.map_err(err)?
}
fn configure_webview(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    #[cfg(windows)]
    window.with_webview(|webview| {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
        };
        use windows_core::Interface;
        unsafe {
            if let Ok(core) = webview.controller().CoreWebView2() {
                if let Ok(settings) = core.Settings() {
                    let _ = settings.SetAreDefaultContextMenusEnabled(false);
                }
                if let Ok(v) = core.cast::<ICoreWebView2_19>() {
                    let _ = v.SetMemoryUsageTargetLevel(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
                }
            }
        }
    })?;
    Ok(())
}
fn main() {
    #[cfg(windows)]
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        std::env::set_var(
            "WEBVIEW2_USER_DATA_FOLDER",
            data_root().join("config").join("WebView2"),
        );
    }
    tauri::Builder::default()
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                configure_webview(&window)?;
            }
            Ok(())
        })
        .manage(Sessions::default())
        .invoke_handler(tauri::generate_handler![dispatch, terminal, test_case])
        .run(tauri::generate_context!())
        .expect("Super Dev failed to start");
}
