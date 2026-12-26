# Super Dev Studio 0.3.0

Windows x64 桌面 IDE 预览版。新版工作台位于 `tauri-app`，使用 Rust、Tauri 2、WebView2、CodeMirror 6 和 xterm.js。旧版 Qt 界面仍可在仓库中单独构建，见 [0.2.1 文档](docs/Qt-0.2.1.md)。两个版本的设置独立保存。

## 开始使用

- 解压整个 `SuperDev-0.3.0-Portable.zip` 到可写目录，运行 `SuperDev.exe`。也可使用安装程序，默认目录为用户主目录下的 SuperDevStudio。需要 Microsoft Edge WebView2 Runtime。
- 首次运行选择主题与本机 g++ 或 clang++。可跳过，在“工具 → 工具中心”或“设置 → 编译与调试”中配置。按 Ctrl+Shift+P 可以搜索命令。常规启动显示欢迎页。
- 程序不捆绑编译器。工具中心列出 Windows x64 版本的 WinLibs、LLVM-MinGW、CMake、Git、Python 和 Qt 在线安装器。下载使用系统 curl 与 HTTPS。带版本摘要的归档按 SHA-256 校验后解压至 tools 目录，安装程序需核对发布者并手动运行。Qt 的组件及版本由官方安装器选择。安装后重新检测，或手动选择工具路径。
- 设置在程序目录的 `config/studio.json`。Windows 默认浏览数据目录为 `config/WebView2`。请勿把含浏览器登录状态、最近打开记录和个人设置的目录直接分享给他人。

## 工作区

按 Ctrl+N 使用默认源新建文件，工具栏的新建按钮可以选择语言。在“设置 → 默认源”中编辑各语言的高亮模板。Ctrl+滚轮改变字号。拖动标签、编辑区分隔条、侧栏与底栏边缘调整布局。向右或向下分栏会移动当前标签，只有一个文件时会创建空编辑组。再次选择同方向的分栏可以合并。右键文件或源码查看上下文操作。

打开 `examples/sum.cpp` 并按 F11，在运行面板键入 `19 23` 回车，预期输出 `sum=42`。F9 编译，F10 运行，Ctrl+F11 测试样例。样例超时为 5 秒，标准输出限制 1 MiB。Ctrl+F8 设置断点，F5 调试，F6 继续，F7 进入，F8 跳过。Windows 独立终端可在运行环境设置中启用，进程结束后窗口自动关闭。

- C/C++ 可在编译设置中开启 clangd。需要本地安装 clangd，其子进程在空闲 25 秒后退出。未启用时使用本地单词、声明匹配与代码片段。调试使用 GDB。打开含 CMakeLists.txt 的文件夹，在“项目”菜单中先配置再构建，输出到 `.superdev/cmake`。
- Python 用 Python 解释器运行，JavaScript 用 Node.js。HTML 实时预览支持内联样式和同目录下的相对 CSS 文件。预览窗隔离脚本，完整网站及其服务端环境需要另行运行。
- 从文件夹使用 Git。右键变更文件暂存或取消暂存，输入说明提交，点击历史记录查看补丁。Git 需单独安装。
- 洛谷支持读取公开题面、数学公式和样例。复制代码后，在独立内嵌官网窗口登录、粘贴并确认提交。网站可能限制访问或更改页面格式。
- “工具 → AI 代码修改”将当前文件和要求发给用户确认的 Chat Completions 服务，先预览，确认后替换，可撤销。可设置环境变量 `SUPERDEV_AI_URL`、`SUPERDEV_AI_MODEL`、`SUPERDEV_AI_KEY`。请勿发送敏感内容。
- 扩展页可导入 VSIX 中的部分配色和代码片段。没有通用 VS Code 脚本扩展宿主，无法运行依赖其 API 的插件。

## Dev-C++ 项目

“新建项目”使用原始 Templates 与 Icons 资源。直接打开 .dev 可管理项目文件、修改属性、编译、链接并调试。原始项目解析、更新和构建计划复用 C++ 模块，由 `core/devhost.exe` 短时调用 QtCore。请保留整个 core 目录。

默认转换可识别的旧编码文本为 UTF-8，先在对应文件旁保存 `.pre-utf8.bak` 备份。可在“设置 → 编辑习惯”关闭自动转换或更换原始编码。建议先复制历史工程验证，尤其是自定义命令、特殊资源、第三方库和旧版编译器选项。构建脚本与被运行的程序拥有用户权限，请仅执行可信项目。

本版尚未覆盖原版的全部选项、调试功能与界面语言。仅在 Windows x64 上构建和验证。WebView2 使用多个进程，整套应用不能保证 50 MB 内存上限。

## 从源码构建

使用 PowerShell 7、Node.js 24、稳定版 Rust、Qt 6.12.1 MinGW、MinGW 15.1、CMake、Ninja 和 Qt Installer Framework 4.11。在仓库根目录运行 `./package-studio.ps1 -QtRoot H:/Qt`。只生成便携包可传 `-PortableOnly`。脚本构建前端、Rust 程序和项目助手，运行单元测试并将文件写入 dist。安装器由 Qt Installer Framework 生成。首次构建需联网取得依赖。

在 tauri-app 中运行 `npm test` 验证命令、Git 图和扩展导入，`npm run build` 后用 `node tests/visual.mjs` 在本机 Edge 中验证启动、分栏、预览与设置页面。普通浏览器预览不提供本机文件、编译和进程服务。

新代码以 GPL-3.0-only 发布。原版参考源码与模板保留原有许可，第三方组件按各自许可分发。
