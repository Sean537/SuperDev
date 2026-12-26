# Super Dev 0.2.1

面向 OI 的 C++20 / Qt 6 桌面 IDE。当前发布目标为 Windows x64。新版源码使用 GPL-3.0-only，原始 Dev-C++ 参考树保留原许可。

## 启动

直接运行 `dist/SuperDev-0.2.1/SuperDev.exe`。移动时复制整个目录。另有 `dist/SuperDev-0.2.1-Portable.zip` 和 `dist/SuperDev-0.2.1-Setup.exe`。程序不附带编译器。配置、主题和内嵌网站数据保存在可执行文件旁的 config 目录。请安装到当前用户可写目录。分享便携包前请排除个人配置、浏览器数据和仓库。

首启可选择本机的 g++ 或 clang++。在本机已测试 `H:/Qt/Tools/mingw1510_64/bin/g++.exe`。也可以手动发起下载，选择 [WinLibs GCC / GCC + LLVM](https://github.com/brechtsanders/winlibs_mingw/releases) 或 [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw/releases)。下载完成后用发布元数据中的 SHA-256 校验，再由 Windows 自带 tar 解压到 compilers。可从“项目 → 配置工具链”重开引导。安装其他工具链时可采用 `compilers/<名称>/bin/g++.exe` 布局。

用 Ctrl+O 打开 examples/sum.cpp，按 F11，编译结束后直接在下方终端输入 `19 23` 并回车。预期结果为 `sum=42`。也可以在“样例测试”填写标准输入和预期输出，按 Ctrl+F11。比较时统一换行并忽略整个输出首尾空白，标准错误与输出合并。默认超时 5 秒，输出限制 1 MiB。程序、编译脚本和插件均以当前用户权限运行，请只运行可信代码。

## 工作区

- 左侧功能栏提供文件、搜索、Git、调试、大纲、洛谷、AI、Shell 和设置。右键文件可以新建、重命名、复制路径和调整项目成员。文件夹树按需加载。支持拖入文件和文件夹。
- 拖动标签排序，拖动分隔线调整大小。右键标签选择“在右侧打开”固定文档，然后在左侧切换文件。右侧为普通文本视图，主编辑器承担语义操作和调试。
- 项目菜单和左下角设置入口提供主题、界面语言、字体、字号、缩进、自动保存、语法、提示、编译参数、调试器、格式化、编码、运行参数、缺省源、AI 和快捷键。英文界面尚有部分中文提示。另可在项目设置中单独调整项目及单元选项。
- 内置 Super Blue、Dev-C++ Classic、VS Code Dark+、Xcode Light、PyCharm Darcula、Midnight 六种配色，支持导入 QSS。配色为独立实现。
- 可配置 clangd 与 clang-format。无 clangd 时使用项目内符号索引和关键词补全。当前 clangd 通过本机 PATH、部分常见安装目录或设置定位，支持读取已有编译数据库。未为所有项目自动生成 compile_commands.json。
- 在行号区点选断点，按 F5 启动 GDB。调试栏显示断点或局部变量，运行菜单提供继续、单步、调用栈和监视。调试依赖工具链中的 GDB。内置 Shell 单独运行，可与编译任务共存。终端支持直接输入、粘贴、历史和行编辑，使用进程管道，尚不支持完整 PTY 和全屏终端程序。
- Git 依赖本机 PATH 中的 Git。左栏展示文件变更、分支和提交图，右键变更可暂存、取消暂存和查看差异。双击提交可查看详情。提交仅写入本地仓库。

| 默认快捷键 | 操作 |
|---|---|
| Ctrl+N / Ctrl+Shift+N | 新建源文件 / 新建项目 |
| Ctrl+O / Ctrl+K 后 Ctrl+O | 打开文件 / 打开文件夹 |
| Ctrl+S / Ctrl+Shift+S / Ctrl+Alt+S | 保存 / 另存 / 全部保存 |
| Ctrl+, / Alt+P | 所有设置 / 项目设置 |
| Ctrl+Shift+P / Ctrl+Shift+F | 命令面板 / 跨文件搜索 |
| F9 / F10 / F11 | 编译 / 运行已有产物 / 编译运行 |
| Ctrl+F9 / Ctrl+F11 | 语法检查 / 样例测试 |
| Ctrl+F8 / F5 / Shift+F5 | 切换断点 / 调试 / 停止 |
| F6 / F7 / F8 / Shift+F8 | 继续 / 进入 / 跳过 / 跳出 |
| Ctrl+F7 / Alt+F8 | 监视表达式 / 调用栈 |
| F12 / Ctrl+F12 / Alt+O | 到声明或定义 / 到实现 / 头源切换 |
| Ctrl+空格 / Ctrl+Alt+L | 手动补全 / 格式化 |
| Ctrl+滚轮 / Ctrl+反斜杠 | 调整字号 / 分栏 |
| Ctrl+反引号 / Ctrl+D | Shell / 发送输入结束符 |
| Ctrl+L / Ctrl+I | 洛谷 / AI 修改预览 |

## Dev-C++ 项目

打开 .dev 后，F11 始终构建该项目。通过文件菜单关闭项目可恢复单文件运行。新建项目读取原版 15 个模板及配套图标，支持 C、C++ 和从已有文件创建。原树缺少 Jackpot_c.txt，新增独立 C 示例补全该模板。部分历史 Windows 示例仍依赖外部 SDK 或旧版头文件。

迁移依据为 Source 下的 Project.pas、Compiler.pas、devCFG.pas、ProjectOptionsFrm.dfm 等。默认在打开项目时检查 .dev 及其目录内被引用的文本源码。对非 UTF-8 文件，先用所选旧编码解码，复制 .pre-utf8.bak 备份，再原子写入 UTF-8。已有备份使用递增编号。符号链接、目录外文件和含空字节的文件跳过。默认旧编码为 GB18030，如原项目使用其他编码请在打开前选择。单凭字节无法可靠判断全部历史编码。原版 Dev-C++ 对 UTF-8 的支持有限，回到旧 IDE 时可恢复备份。

支持常见 v2 格式、虚拟目录、单元编译和链接、C/C++ 混编、RC、资源图标、版本信息、Common Controls 清单、输出路径、链接参数、命令行、自定义 Makefile 和部分单元构建命令。项目设置对照原版 25 个 CompilerSettings 位置，支持原版字母编码。旧项目固定的标准选项和编译参数可覆盖工具栏。涉及自定义构建时会提示确认。项目设置保存会保留未知字段和注释，可能重排字段。

### 当前兼容边界

尚未实现原版每项功能或保证全部 .dev 无损往返。特别是早期项目结构、编译器编号映射、旧 Makefile 宏和对象文件布局、PrivateResource、MakeIncludes、构建日志选项、旧版工具链与外部 SDK 均存在兼容边界。图形调试暂不覆盖进程附加、CPU 和寄存器窗口、性能分析及完整调用栈浏览。还缺少原版部分导入导出、包管理、编辑器细项和快捷键。部分设置可保存在 .dev 中，但构建器尚未消费所有字段。跨平台构建逻辑保留，目前仅在 Windows 实测。

## 洛谷、AI 和插件

洛谷侧栏按题号读取公开题面并导入样例，也支持导入带 samples 或 tests 的本地 JSON。在 Windows 上使用 WebView2 Runtime 打开官网原题、社区和提交页。“复制并提交…”会将当前文件放入剪贴板，仍需在内嵌官网登录、选择语言、粘贴并确认提交。公开页面结构或访问策略变化可能影响解析。开发验证没有提交代码或发布社区内容。

AI 支持兼容 Chat Completions 的接口。可从设置填写 URL、模型和仅在本次运行中保留的密钥，也可预设 SUPERDEV_AI_KEY、SUPERDEV_AI_URL、SUPERDEV_AI_MODEL。确认后发送当前文件全文及修改要求，预览确认后替换，可撤销。尚未实现跨文件自主 Agent。请勿发送含敏感内容的文件。

在 plugins 目录放置 JSON 并重启即可注册命令插件。支持 {file} 与 {root} 替换。

```json
{"name":"当前文件历史","program":"git","args":["--no-pager","log","--oneline","--","{file}"]}
```

## 构建与测试

本机 PowerShell 运行 `./package.ps1`。默认使用 H:/Qt 下的 Qt 6.12.1、MinGW 15.1、CMake、Ninja、Qt Installer Framework 4.11。加 -PortableOnly 跳过安装包。首次构建从 Microsoft NuGet 下载固定版本 WebView2 SDK 并校验摘要。程序目录和 ZIP 分开生成，配置及已下载的编译器不会被放入 ZIP。

```powershell
./package.ps1
./tests/verify-release.ps1 -Online
```

验证脚本从 ZIP 解压到独立目录，测试本机工具链选择、终端输入、Shell、设置和模板窗口、分栏、断点、clangd、Git 图和样例。-Online 额外读取公开 P1001 题面。Windows 构建测试还验证原版项目读取、C/C++ 混编、windres、图标及清单、GB18030 转码与备份、未知字段保留。工具链整包下载、账户操作和系统安装卸载暂未端到端验证。

通用构建要求 Qt 6.5+ Widgets、QuickWidgets、Network 和 PrintSupport，Qt 6.12 WebView 可选。

```sh
cmake -S . -B build-release -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH=/path/to/Qt
cmake --build build-release --parallel
ctest --test-dir build-release --output-on-failure
```

## 许可

新版代码见 LICENSE。原版参考树、模板和图标请查阅 devcpp_source_code/COPYING.txt。Qt、WebView2 及其他第三方组件保留各自许可。当前包用于本地测试。公开分发前仍需核对原版资产许可兼容性、版权声明和对应源码提供方式。
