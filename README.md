# Super Dev 0.1.0 预览版

面向 OI 的 C++20 / Qt 6 桌面 IDE。当前验证环境为 Windows x64、Qt 6.12.1 和 MinGW-w64 GCC 15.1。新版代码使用 GPL-3.0-only。原版 Delphi 参考树保留自己的许可，未链接进新版程序。

## 开始使用

运行 `dist/SuperDev/SuperDev.exe`，移动时复制整个目录。也可以解压 `dist/SuperDev-Portable.zip` 或运行离线安装程序 `dist/SuperDev-Setup.exe`。安装器默认勾选 MinGW，已有工具链时可取消。请选择当前用户有写权限的目录。设置和自定义主题位于程序旁的 `config/`，命令插件位于 `plugins/`。

打开 `examples/sum.cpp`，按 F11，等编译结束后在底部输入框输入 `19 23` 并回车，输出应为 `sum=42`。也可在“样例测试”页分别输入数据和预期结果，按 Ctrl+F11。比较时统一换行并忽略整个输出首尾空白。限制为 5 秒、1 MiB，标准错误与输出合并。本地执行没有隔离，请只构建和运行可信项目。

|快捷键|功能|
|---|---|
|Ctrl+N / Ctrl+Shift+N|新建源文件 / 新建控制台项目|
|Ctrl+O / Ctrl+S / Ctrl+Shift+S|打开 / 保存 / 另存为|
|F9 / F10 / F11|编译 / 运行已有产物 / 编译运行|
|F5 / Shift+F5|启动命令行 GDB / 停止当前内置任务|
|Ctrl+F / F3 / Ctrl+H / Ctrl+G|查找 / 下一处 / 全部替换 / 跳行|
|Ctrl+/|切换行注释|
|Ctrl+B / Ctrl+J|显示或隐藏侧栏 / 底部面板|
|Ctrl+反引号 / Ctrl+D|启动 Shell / 结束标准输入|
|Ctrl+L / Ctrl+I|打开洛谷题目 / AI 修改预览|
|Ctrl+Shift+G|查看 Git 状态|

工具菜单可编辑“缺省源”和导入 QSS。使用运行菜单切换独立窗口，关闭该窗口结束对应进程。内置 Shell 和运行任务共用一个通道，运行前先输入 exit 退出 Shell。当前使用进程管道和逐行输入，尚无 PTY、ANSI 终端模拟或图形断点。编辑器支持关键词补全，尚未接入 clangd。

## 项目兼容性

用 Ctrl+O 打开 .dev。只要项目仍打开，编译目标就固定为该项目。选择文件菜单的“关闭项目”回到单文件模式。新建项目时先选择 .dev 的保存位置，再选择已有文件，取消选文件则尝试新建 main.cpp。打开旧项目不会重写它。源文件保存为 UTF-8，保留 BOM 和 CRLF 偏好。旧编码按系统本地编码尝试读取，转换前请检查文字。

实现依据为 `devcpp_source_code/Source/Project.pas`、`Compiler.pas` 和原版编译器选项顺序。支持常见 v2 项目、虚拟目录、C/C++ 混编、显式 RC 单元、Compile/CompileCpp/Link、Priority、包含和库目录、额外目标文件、编译链接参数、覆盖输出名和命令行参数。部分 CompilerSettings 会覆盖工具栏标准和优化级别。工具栏优先发现 `compilers/<名称>/bin/g++` 和 clang++，也可手动添加。Windows 资源需 windres。

仍缺少旧版格式迁移、已有项目的完整属性编辑与回写、自定义 Makefile 和单元构建命令、自动生成版本资源、图标、清单、部分 CPU 选项和编译器编号映射。自定义构建命令会被拒绝。旧版 32 位选项需要另备兼容工具链。静态库和动态库路径尚未全面验证。Windows 专用资源及库无法直接移植到其他系统。

## 集成

- Git 菜单调用 PATH 中的 Git，支持初始化、状态、差异、暂存当前文件、提交暂存内容和查看历史。未随包分发 Git。
- 洛谷按题号打开网页。有可用 Qt 6.12 WebView 后端时使用嵌入视图，本机 MinGW 套件缺少后端，改用系统浏览器。可导入本地 JSON 的 `samples`、`currentData.problem.samples` 二元组数组或 Competitive Companion 的 `tests` 输入输出对象数组。暂不支持登录、自动抓题或提交。
- AI 使用兼容 Chat Completions 的接口。启动前通过环境变量设置 `SUPERDEV_AI_KEY`、`SUPERDEV_AI_MODEL` 和完整的 `SUPERDEV_AI_URL`。默认模型 gpt-4.1-mini，默认地址 https://api.openai.com/v1/chat/completions 。允许本机 HTTP。确认输入请求后发送当前文件全文，预览确认后替换，可撤销。未实现跨文件自主 Agent 和行内预测。不要发送含敏感内容的文件。
- 在 plugins 下放置 UTF-8 JSON 并重启，例如 `{"name":"查看当前文件历史","program":"git","args":["--no-pager","log","--oneline","--","{file}"]}`。支持 {file} 和 {root} 替换。执行前确认命令，仅安装可信插件。

## 构建和验证

本机 PowerShell 运行 `./package.ps1`，默认使用 H:\Qt 下的 Qt 6.12.1、MinGW 15.1、CMake、Ninja 和 Qt Installer Framework 4.11。加 `-PortableOnly` 跳过安装包。部署前执行 CTest。制作便携压缩包请从干净的分发目录打包，避免包含个人设置。

其他平台需要 Qt 6.5+ Widgets、QuickWidgets、Network 和系统工具链，QtWebView 可选。以下为通用构建命令，macOS 和 Linux 仍需实机验证。

```sh
cmake -S . -B build-release -DCMAKE_BUILD_TYPE=Release -DCMAKE_PREFIX_PATH=/path/to/Qt
cmake --build build-release --parallel
ctest --test-dir build-release --output-on-failure
```

CTest 读取原版 TestProject.dev，并在临时目录创建混合语言项目验证编译、链接和运行。Windows 另测 windres。用 `SuperDev.exe --smoke <sum.cpp副本路径>` 测试 F11 动作，设置 SUPERDEV_TEST_SAMPLE=1 则测试 Ctrl+F11。测试会在示例旁生成构建产物，在应用目录写入 smoke.log 和 smoke.png。

## 许可和分发

新版源码见 LICENSE。参考资料见 devcpp_source_code/COPYING.txt。Qt、MinGW 及其依赖保留各自许可。当前产物用于本地测试。对外发布前需核对所分发组件的许可、版权声明和对应源码提供方式。
