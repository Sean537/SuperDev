function Controller() {
    if (installer.isInstaller() && !installer.isCommandLineInstance()) {
        installer.setDefaultPageVisible(QInstaller.ComponentSelection, false);
        installer.setDefaultPageVisible(QInstaller.StartMenuSelection, false);
    }
}

Controller.prototype.IntroductionPageCallback = function () {
    if (!installer.isInstaller()) return;
    var page = gui.currentPageWidget();
    page.title = "欢迎安装 Super Dev";
    page.MessageLabel.setText(
        "<p style='font-size:22px;color:#165799'><b>创意无限</b></p>" +
        "<p>在一个工作区里编写 C++、Python 和网页。<br>支持 Dev-C++ 项目、分栏预览和多标签终端。</p>" +
        "<br><p><b>安装后如何开始？</b></p>" +
        "<p>首次启动时，在「连接开发工具」中选择已有的编译器，或在线下载。安装包不含编译器。</p>" +
        "<p style='color:#536983'>Windows x64　·　需要 Microsoft Edge WebView2</p>"
    );
};

Controller.prototype.TargetDirectoryPageCallback = function () {
    if (!installer.isInstaller()) return;
    var page = gui.currentPageWidget();
    page.title = "选择安装位置";
    page.MessageLabel.setText("请选择程序目录。安装到 Program Files 时，Windows 可能要求管理员授权。设置和下载的工具将单独保存在当前用户目录。");
};

Controller.prototype.ReadyForInstallationPageCallback = function () {
    if (installer.isInstaller()) gui.currentPageWidget().title = "准备安装 Super Dev";
};

Controller.prototype.PerformInstallationPageCallback = function () {
    if (installer.isInstaller()) gui.currentPageWidget().title = "正在安装 Super Dev";
};

Controller.prototype.FinishedPageCallback = function () {
    if (installer.isInstaller() && installer.status === QInstaller.Success)
        gui.currentPageWidget().title = "安装完成";
};
