# 构建、验证与发行

## 架构

| 位置 | 职责 |
| --- | --- |
| `tauri-app/src` | Vite 前端、CodeMirror、xterm.js、窗口和工作区 |
| `tauri-app/src-tauri/src` | Rust 本机命令、终端、语义服务、更新检查与 AI 文件访问 |
| `src` | C++ 项目助手 devhost，使用 QtCore 解析并更新 .dev，生成构建步骤 |
| `devcpp_source_code` | 原版模板、图标、测试工程与许可 |
| `tests`、`tauri-app/tests` | 兼容性、单元、图形界面和桌面集成测试 |
| `installer` | Qt Installer Framework 离线安装器模板 |

主程序由 Tauri 承载。QtCore 仅在短时运行的项目助手中加载。开发机上的旧 Qt GUI 构建不参与本版打包。

## Windows x64 构建

使用 PowerShell 7、Node.js 24、npm、稳定版 Rust、WebView2 Runtime。使用 Rust GNU 工具链时确保安装 x86_64-pc-windows-gnu 目标，使用 MSVC 需安装对应 C++ 生成工具和 Windows SDK。首次运行会联网获取依赖和 WebView2 SDK。

脚本默认使用 H:/Qt 下的 6.12.1/mingw_64、Tools/mingw1510_64、Tools/CMake_64、Tools/Ninja 和 Tools/QtInstallerFramework/4.11。其他根目录使用 -QtRoot 传入。保持 Cargo 目标目录可写且路径不含空格。

```powershell
./package-studio.ps1 -QtRoot H:/Qt
```

加 `-PortableOnly` 跳过安装器。只有已安装与锁文件匹配的前端依赖时才使用 `-SkipInstall`。打包脚本核对版本、构建 devhost、运行 CTest、Node 和 Rust 测试、生成生产前端和桌面二进制，从独立暂存目录生成发行文件。目标程序正在运行时请先退出再覆盖。

打包脚本生成便携包后才把 `installed.flag` 写入安装器暂存目录。安装器使用 `@ApplicationsDirX64@` 获取系统 64 位程序目录。运行时，标记文件决定配置和工具的存储位置。不要把标记文件加入便携包。

## 开发与验证

在 tauri-app 目录运行 `npm ci`、`npm run dev` 预览前端。浏览器预览不提供本地文件与进程服务。执行 `npm run build` 后运行 `node tests/visual.mjs`，通过本机 Edge 验证菜单、设置、编辑组和实时预览。截图位于 build-release/webshots。

桌面集成测试需要先完成常规构建，以准备项目助手和 WebView2 加载器。安装 Python、Git、GDB、clangd，确保工具可被检测到。采用和打包时一致的 Cargo 工具链与目标目录，在项目根目录执行下列命令。

```powershell
$env:CARGO_TARGET_DIR = "$env:LOCALAPPDATA\SuperDevCargo03"
Push-Location tauri-app
npm run build -- --mode integration
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
Pop-Location
./tests/verify-release.ps1 -QtRoot H:/Qt -Python C:/Python314/python.exe
```

测试在 build-release 下创建独立目录，使用本机 127.0.0.1 的 15783 端口模拟 AI 服务，另行读取公开洛谷题面与发行版列表。它只操作测试文件。集成构建仅用于验证。结束后重新运行打包脚本生成生产版。

## 发布清单

1. 保持 package.json、npm 锁文件、Cargo.toml、Cargo.lock、tauri.conf.json 和 CMake 版本一致。更新 README 与 CHANGELOG。
2. 在干净目录解压发行包，检查首次引导、关闭保存提示、项目助手与 F11。确认压缩包没有用户配置、编译器和测试结果。
3. 核对 `dist` 中便携 ZIP、安装 EXE 与 SHA-256 清单。若要签名，应在签名后重新生成摘要。
4. 公开发布时使用形如 `v1.0.0` 的正式版本标签，附上发行说明、校验文件和对应源码。更新检查不识别预发布后缀。打包脚本不会自动创建标签、推送仓库或发布发行版。
