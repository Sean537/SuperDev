# Super Dev v1.0.0

Super Dev 是一款以 C/C++ 为主的桌面 IDE，支持 Python 和 Web 开发。保留 Dev-C++ 的 F11 编译运行、默认源、项目模板和编译器切换，提供可拖动的编辑组、Git 历史图、交互式终端和可选 AI 助手。

[GitHub](https://github.com/Sean537/SuperDev) · [Gitee](https://gitee.com/sean537/SuperDev) · [使用手册](docs/guide.md) · [构建与测试](docs/build.md) · [发行说明](CHANGELOG.md)

![Super Dev 工作台](docs/workbench.png)

## 安装

目前提供 **Windows x64** 版本。推荐使用更新后的 Windows 10 或 Windows 11，并安装 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。程序使用系统 curl 和 tar 下载和解压开发工具。

| 文件 | 用途 |
| --- | --- |
| `SuperDev-1.0.0-Portable.zip` | 完整解压到可写目录，双击 `SuperDev.exe`。移动时复制整个目录 |
| `SuperDev-1.0.0-Setup.exe` | 使用安装向导，默认安装到用户主目录下的 SuperDevStudio |
| `SuperDev-1.0.0-SHA256.txt` | 在 PowerShell 中使用 `Get-FileHash .\SuperDev-1.0.0-Portable.zip` 等命令核对摘要 |

发行文件可在 [GitHub Releases](https://github.com/Sean537/SuperDev/releases) 或 [Gitee 发行版](https://gitee.com/sean537/SuperDev/releases) 发布后获取。自行构建的产物位于 `dist`。

## 第一次编译

1. 启动后选择主题。若已有编译器，在引导中选择 `g++.exe` 或 `clang++.exe`。
2. 如果尚未安装，进入 **工具 → 工具中心**，选择 WinLibs GCC 和版本，确认下载。下载完成后在顶部下拉框选择编译器。
3. 打开程序目录下的 `examples/sum.cpp`，按 **F11**。在运行面板输入 `19 23` 并回车，应显示 `sum=42`。
4. 用 **Ctrl+N** 创建源文件。初始内容可在 **设置 → 默认源** 中编辑。用 **Ctrl+Shift+P** 搜索命令。

安装包不附带编译器、Python、Git 或 AI 模型。编辑器可以离线使用。下载、检查更新、洛谷和远程 AI 需要网络连接。

## 使用提示

- **窗口**　拖动顶部空白处移动窗口。在“设置 → 布局与存储”中切换左右窗口按钮。鼠标悬停在菜单上可以展开，按 Esc 关闭。
- **终端**　到“设置 → 运行环境”选择 CMD、PowerShell、PowerShell 7、Windows Terminal 或自定义程序。
- **AI**　在“AI → AI 助手设置”选择模型。按 Ctrl+Alt+Space 请求补全，Ctrl+Alt+A 打开文件 Agent。请先阅读[发送范围和备份说明](docs/guide.md#ai-助手)。
- **历史项目**　首次打开旧编码项目时默认备份并转为 UTF-8。建议先复制工程验证特殊资源、自定义命令和第三方库。
- **升级**　退出程序后备份 `config` 和 `tools`。便携版建议解压到新目录，再复制需要的配置和工具。旧 Qt 版的配置格式不同。

## 作者与许可

作者 [GitHub @Sean537](https://github.com/Sean537) · [Bilibili @山地奥斯卡537](https://search.bilibili.com/upuser?keyword=山地奥斯卡537) · [邮箱](mailto:wushaoquan666@outlook.com) · [个人网站](https://www.ithink537.top/)

Super Dev 按 [GPL-3.0-only](LICENSE) 发布。Dev-C++ 模板、图标和测试项目来自 Orwell Dev-C++ 5.11，保留原许可。源码中的许可文件位于 `devcpp_source_code/COPYING.txt`，发行包中的第三方声明位于 `licenses`。
