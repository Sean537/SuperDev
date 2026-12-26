//! On-demand clangd. One connection per workspace, released after an idle period.
use super::{err, program, with_bin, Result};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    process::{Child, ChildStdin, ChildStdout, Stdio},
    sync::{mpsc, Mutex, OnceLock},
    time::Duration,
};
use tauri::Url;

struct Server {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
    version: u64,
    docs: HashMap<String, String>,
}
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
fn uri(file: &str) -> Result<String> {
    Url::from_file_path(file)
        .map(|u| u.to_string())
        .map_err(|_| "无效文件路径".into())
}
impl Server {
    fn send(&mut self, msg: Value) -> Result<()> {
        let data = msg.to_string();
        write!(self.stdin, "Content-Length: {}\r\n\r\n{}", data.len(), data).map_err(err)?;
        self.stdin.flush().map_err(err)
    }
    fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.version += 1;
        self.send(json!({"jsonrpc":"2.0","method":method,"params":params,"id":self.version}))?;
        loop {
            let mut len = 0;
            loop {
                let mut line = String::new();
                if self.stdout.read_line(&mut line).map_err(err)? == 0 {
                    return Err("clangd 已退出".into());
                }
                if line.trim().is_empty() {
                    break;
                }
                if let Some(size) = line.strip_prefix("Content-Length:") {
                    len = size.trim().parse::<usize>().map_err(err)?;
                }
            }
            if len == 0 || len > 8_388_608 {
                return Err("无效响应长度".into());
            }
            let mut bytes = vec![0; len];
            self.stdout.read_exact(&mut bytes).map_err(err)?;
            let msg: Value = serde_json::from_slice(&bytes).map_err(err)?;
            if msg.get("method").is_none() && msg["id"] == self.version {
                if let Some(e) = msg["error"]["message"].as_str() {
                    return Err(e.to_owned());
                }
                return Ok(msg["result"].clone());
            }
        }
    }
    fn start(options: &Value) -> Result<Self> {
        let s = |k: &str| options[k].as_str().unwrap_or("");
        let mut cmd = program(s("tool"));
        cmd.current_dir(s("root")).args([
            "-j=1",
            "--background-index=false",
            "--clang-tidy=false",
            "--limit-results=60",
            "--log=error",
            "--pch-storage=disk",
        ]);
        cmd.env("PATH", with_bin(s("bin")));
        if !s("compiler").is_empty() {
            cmd.arg(format!("--query-driver={}", s("compiler")));
        }
        let mut child = cmd
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(err)?;
        let mut server = Self {
            stdin: child.stdin.take().unwrap(),
            stdout: BufReader::new(child.stdout.take().unwrap()),
            child,
            version: 0,
            docs: HashMap::new(),
        };
        server.request("initialize",json!({"processId":std::process::id(),"rootUri":uri(s("root"))?,"capabilities":{},"initializationOptions":{"fallbackFlags":options["flags"]}}))?;
        server.send(json!({"jsonrpc":"2.0","method":"initialized","params":{}}))?;
        Ok(server)
    }
    fn query(&mut self, a: &Value) -> Result<Value> {
        let method = match a["method"].as_str() {
            Some(m @ ("completion" | "definition" | "declaration" | "signatureHelp")) => {
                format!("textDocument/{m}")
            }
            _ => return Err("不支持的语义请求".into()),
        };
        let file = uri(a["path"].as_str().unwrap_or(""))?;
        let text = a["text"].as_str().unwrap_or("");
        let version = self.version + 1;
        match self.docs.get(&file){
      None=>self.send(json!({"jsonrpc":"2.0","method":"textDocument/didOpen","params":{"textDocument":{"uri":file,"languageId":a["language"],"text":text,"version":version}}}))?,
      Some(old) if old!=text=>self.send(json!({"jsonrpc":"2.0","method":"textDocument/didChange","params":{"textDocument":{"uri":file,"version":version},"contentChanges":[{"text":text}]}}))?,
      _=>{}
    }
        self.docs.insert(file.clone(), text.into());
        let mut result = self.request(
            &method,
            json!({"textDocument":{"uri":file},"position":a["position"]}),
        )?;
        if let Some(locations) = result.as_array_mut() {
            for item in locations {
                if let Some(p) = item["uri"]
                    .as_str()
                    .and_then(|s| Url::parse(s).ok())
                    .and_then(|u| u.to_file_path().ok())
                {
                    item["path"] = json!(super::path(&p));
                }
            }
        }
        Ok(result)
    }
}

type Query = (Value, mpsc::Sender<Result<Value>>);
static CLIENT: OnceLock<Mutex<Option<mpsc::Sender<Query>>>> = OnceLock::new();
fn worker(rx: mpsc::Receiver<Query>) {
    let mut server: Option<(Value, Server)> = None;
    while let Ok((a, tx)) = rx.recv_timeout(Duration::from_secs(25)) {
        let options = &a["options"];
        if server.as_ref().map(|s| &s.0) != Some(options) {
            server = None;
            match Server::start(options) {
                Ok(s) => server = Some((options.clone(), s)),
                Err(e) => {
                    let _ = tx.send(Err(e));
                    continue;
                }
            }
        }
        let response = server.as_mut().unwrap().1.query(&a);
        if response.is_err() {
            server = None
        }
        let _ = tx.send(response);
    }
}
pub fn query(a: Value) -> Result<Value> {
    let (tx, rx) = mpsc::channel();
    let mut client = CLIENT.get_or_init(Default::default).lock().map_err(err)?;
    if !client
        .as_ref()
        .is_some_and(|sender| sender.send((a.clone(), tx.clone())).is_ok())
    {
        let (send, recv) = mpsc::channel();
        send.send((a, tx)).map_err(err)?;
        *client = Some(send);
        std::thread::spawn(move || worker(recv));
    }
    drop(client);
    rx.recv_timeout(Duration::from_secs(10)).map_err(err)?
}
