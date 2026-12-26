#include "window.h"

static const QStringList themes{"Super Blue","Dev-C++ Classic","VS Code Dark+","Xcode Light","PyCharm Darcula","Midnight","custom"};
void Window::theme(QString path){
    static const QStringList palettes{
        "171e2a 101621 121925 202a39 303c51 273754 dbe6f5 3081f7 275eb9 a6b9d4 779c8b efb88a c29dff 75b8ff 6edbc8",
        "ece9d8 ffffff dcd9c8 f8f6ee bcb7a4 deded3 101010 254f98 4373be 505668 008000 0000ff 800080 000080 006677",
        "252526 1e1e1e 333333 303031 454545 393940 d4d4d4 007acc 094771 bdbdbd 6a9955 ce9178 b5cea8 569cd6 dcdcaa",
        "f1f3f7 ffffff e8ebf1 ffffff cdd2dc dee8f7 242630 0069db 347dc7 5d6678 5d6c79 c41a16 1c00cf 9b2393 326d74",
        "3c3f41 2b2b2b 313335 45494a 54585a 474b50 a9b7c6 365880 214283 c5c9cb 909090 6a8759 6897bb cc7832 ffc66d",
        "121219 0b0b12 0e0e16 1e1d29 353443 302842 e4def9 7656c4 6343aa b8aad6 858599 ffba9e ff87ab c790ff 75e1fa"};
    auto colors=palettes.value(themes.indexOf(path),palettes.first()).split(' ');
    for(auto &c:colors)c.prepend('#');
    auto css=textFile(":/ui/dark.qss");
    int n=0;
    for(QString key:{"panel","editor","rail","input","border","hover","text","accent","select","icon"})css.replace("#"+key,colors[n++]);
    if(path=="custom")css+="\n"+textFile(config+"themes/custom.qss");
    qApp->setProperty("iconColor",colors[9]);qApp->setProperty("syntax",colors.mid(10));
    qApp->setStyleSheet(css);
    for(auto a:findChildren<QAction*>())if(a->objectName().startsWith("icon-"))a->setIcon(glyph(a->objectName().mid(5)));
}
QString Window::defaultText()const{
    return settings.value("defaultLang","C++")=="C"?settings.value("ctemplate","#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n").toString():sourceTemplate;
}
void Window::applySettings(){
    theme(settings.value("theme","Super Blue").toString());
    standard->setCurrentText(settings.value("std","gnu++20").toString());
    external->setChecked(settings.value("external").toBool());
    for(int i=0;i<tabs->count();i++)editor(i)->configure(settings);
    auto seconds=settings.value("autosave",0).toInt();autoSave.stop();if(seconds>0)autoSave.start(seconds*1000);
    auto f=log->font();f.setFamily(settings.value("font","Consolas").toString());f.setPointSize(settings.value("terminalSize",11).toInt());log->setFont(f);
    updateMirror();startLanguage();
}
void Window::settingsPage(int index){
    QDialog dialog(this);dialog.resize(880,640);dialog.setWindowTitle(trUI("设置","Settings"));
    auto outer=new QVBoxLayout(&dialog);
    auto row=new QHBoxLayout;outer->addLayout(row);
    auto nav=new QListWidget;nav->setFixedWidth(186);row->addWidget(nav);
    auto pages=new QStackedWidget;row->addWidget(pages);
    connect(nav,&QListWidget::currentRowChanged,pages,&QStackedWidget::setCurrentIndex);
    QFormLayout *form=nullptr;
    QVector<std::function<void()>> save;
    auto page=[&](QString name,QString icon){
        new QListWidgetItem(glyph(icon),name,nav);
        auto area=new QScrollArea;auto body=new QWidget;area->setWidgetResizable(true);area->setWidget(body);pages->addWidget(area);
        form=new QFormLayout(body);form->setSpacing(15);form->setContentsMargins(20,8,24,16);
        auto title=new QLabel(name);title->setObjectName("hero");form->addRow(title);
    };
    auto combo=[&](QString label,QString key,QStringList choices,QString value){
        auto c=new QComboBox;c->addItems(choices);c->setCurrentText(settings.value(key,value).toString());form->addRow(label,c);
        save<<[this,key,c]{settings.setValue(key,c->currentText());};return c;
    };
    auto check=[&](QString label,QString key,bool value=true){
        auto c=new QCheckBox(label);c->setChecked(settings.value(key,value).toBool());form->addRow(c);
        save<<[this,key,c]{settings.setValue(key,c->isChecked());};
    };
    auto number=[&](QString label,QString key,int value,int min,int max){
        auto c=new QSpinBox;c->setRange(min,max);c->setValue(settings.value(key,value).toInt());form->addRow(label,c);
        save<<[this,key,c]{settings.setValue(key,c->value());};
    };
    auto line=[&](QString label,QString key,QString value=""){
        auto c=new QLineEdit(settings.value(key,value).toString());form->addRow(label,c);
        save<<[this,key,c]{settings.setValue(key,c->text());};return c;
    };
    page(trUI("外观与语言","Appearance"),"settings");
    combo(trUI("界面语言（重启生效）","Language (restart)"),"lang",{"简体中文","English"},"简体中文");
    auto themeList=combo(trUI("配色方案","Theme"),"theme",themes,"Super Blue");
    auto import=new QPushButton(trUI("导入 QSS 主题","Import QSS theme"));form->addRow(import);
    QString css;
    connect(import,&QPushButton::clicked,&dialog,[&]{
        auto file=QFileDialog::getOpenFileName(&dialog,"Theme",config+"themes","*.qss");
        if(!file.isEmpty()){css=textFile(file);themeList->setCurrentText("custom");}
    });
    auto font=new QFontComboBox;font->setFontFilters(QFontComboBox::MonospacedFonts);font->setCurrentFont(QFont(settings.value("font","Consolas").toString()));
    form->addRow(trUI("代码字体","Editor font"),font);save<<[this,font]{settings.setValue("font",font->currentFont().family());};
    number(trUI("字号","Font size"),"size",12,6,60);
    number(trUI("终端字号","Terminal size"),"terminalSize",11,6,60);
    page(trUI("编辑器","Editor"),"code");
    number(trUI("缩进宽度","Tab width"),"tab",4,1,16);
    check(trUI("用空格缩进","Insert spaces"),"spaces");check(trUI("自动缩进","Auto indent"),"indent");
    check(trUI("行号","Line numbers"),"numbers");check(trUI("显示空白符","Show whitespace"),"whitespace",false);
    check(trUI("自动换行","Word wrap"),"wrap",false);check(trUI("语法高亮","Syntax highlighting"),"syntax");
    check(trUI("自动补全","Completion"),"completion");check(trUI("匹配括号","Pair brackets"),"pair");
    check(trUI("函数签名提示","Function hints"),"hints");check(trUI("保存时删除行尾空白","Trim trailing spaces"),"trim",false);
    number(trUI("自动保存间隔（秒，0 关闭）","Autosave (seconds, 0 off)"),"autosave",0,0,3600);
    page(trUI("编译器","Toolchain"),"debug");
    auto tool=new QComboBox;tool->setSizeAdjustPolicy(QComboBox::AdjustToMinimumContentsLengthWithIcon);
    for(int i=0;i<compiler->count();++i)tool->addItem(compiler->itemData(i).toString());
    tool->setCurrentIndex(compiler->currentIndex());
    auto browse=new QPushButton(trUI("选择编译器","Browse"));
    connect(browse,&QPushButton::clicked,&dialog,[&]{auto f=QFileDialog::getOpenFileName(&dialog,"g++ / clang++");if(!f.isEmpty()){tool->addItem(f);tool->setCurrentIndex(tool->count()-1);}});
    form->addRow(browse,tool);
    QStringList cpp;for(int i=0;i<standard->count();i++)cpp<<standard->itemText(i);
    combo("C++","std",cpp,"gnu++20");
    combo("C","cstd",{"c90","c99","c11","c17","c23","gnu90","gnu99","gnu11","gnu17","gnu23"},"gnu17");
    line(trUI("C 编译参数","C flags"),"flags/compiler");
    line(trUI("C++ 编译参数","C++ flags"),"flags/cppcompiler");
    line(trUI("链接参数","Link flags"),"flags/linker");
    line(trUI("格式化工具","Formatter"),"format");
    combo(trUI("代码风格","Code style"),"style",{"LLVM","Google","Chromium","Mozilla","WebKit","Microsoft","GNU","file"},"LLVM");
    line("GDB","gdb");
    line("clangd","clangd",Language::detect());
    page(trUI("文件与运行","Files & Run"),"files");
    combo(trUI("旧项目原编码","Legacy encoding"),"codec",{"GB18030","Big5","Windows-1252","Shift_JIS","System"},"GB18030");
    check(trUI("打开项目时备份并转为 UTF-8","Back up and convert projects to UTF-8"),"migrate");
    check(trUI("独立运行窗口","Separate console"),"external",false);
    line(trUI("单文件运行参数","Arguments"),"arguments");
    number(trUI("样例超时（秒）","Sample timeout (s)"),"limit",5,1,300);
#ifdef Q_OS_WIN
    line("Shell","shell",qEnvironmentVariable("COMSPEC","cmd.exe"));
#else
    line("Shell","shell",qEnvironmentVariable("SHELL","/bin/sh"));
#endif
    auto options=new QPushButton(trUI("当前项目设置","Project settings"));options->setEnabled(!project.file.isEmpty());form->addRow(options);
    connect(options,&QPushButton::clicked,this,&Window::projectOptions);
    page(trUI("缺省源","Templates"),"file");
    combo(trUI("默认语言","Default language"),"defaultLang",{"C++","C"},"C++");
    auto ct=new QPlainTextEdit(settings.value("ctemplate","#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n").toString());
    auto cppt=new QPlainTextEdit(sourceTemplate);form->addRow("C++",cppt);form->addRow("C",ct);
    page(trUI("AI 助手","AI Assistant"),"ai");
    line("URL","endpoint",qEnvironmentVariable("SUPERDEV_AI_URL","https://api.openai.com/v1/chat/completions"));
    line(trUI("模型","Model"),"model",qEnvironmentVariable("SUPERDEV_AI_MODEL","gpt-4.1-mini"));
    auto key=new QLineEdit(sessionKey);key->setEchoMode(QLineEdit::Password);
    form->addRow(trUI("密钥（仅本次运行）","Key (session only)"),key);
    page(trUI("快捷键","Shortcuts"),"terminal");
    for(auto a:findChildren<QAction*>()){
        if(a->shortcut().isEmpty())continue;
        auto seq=new QKeySequenceEdit(a->shortcut());form->addRow(a->text(),seq);
        save<<[this,a,seq]{if(!seq->keySequence().isEmpty()){a->setShortcut(seq->keySequence());settings.setValue("keys/"+a->objectName(),a->shortcut().toString());}};
    }
    nav->setCurrentRow(index);
    auto buttons=new QDialogButtonBox(QDialogButtonBox::Save|QDialogButtonBox::Cancel);
    outer->addWidget(buttons);connect(buttons,&QDialogButtonBox::accepted,&dialog,&QDialog::accept);connect(buttons,&QDialogButtonBox::rejected,&dialog,&QDialog::reject);
    if(!dialog.exec())return;
    if(!css.isEmpty()){QSaveFile f(config+"themes/custom.qss");if(!f.open(QFile::WriteOnly)||f.write(css.toUtf8())<0||!f.commit())return warn(f.errorString());}
    for(auto fn:save)fn();
    sessionKey=key->text();sourceTemplate=cppt->toPlainText();
    settings.setValue("template",sourceTemplate);settings.setValue("ctemplate",ct->toPlainText());
    if(!tool->currentText().isEmpty())configureCompiler(tool->currentText());
    settings.sync();applySettings();
}
void Window::translateUi(QWidget *w){
    const QMap<QString,QString> labels={
        {"文件(&F)","&File"},{"编辑(&E)","&Edit"},{"视图(&V)","&View"},{"运行(&R)","&Run"},{"工具(&T)","&Tools"},{"插件(&P)","&Plugins"},
        {"新建","New"},{"新建项目…","New Project…"},{"打开","Open"},{"保存","Save"},{"另存为…","Save As…"},{"全部保存","Save All"},{"关闭","Close"},{"关闭项目","Close Project"},
        {"查找","Find"},{"查找下一个","Find Next"},{"全部替换","Replace All"},{"转到行","Go to Line"},{"切换行注释","Toggle Comment"},
        {"资源管理器","Explorer"},{"输出面板","Panel"},{"全屏","Full Screen"},{"添加编译器…","Add compiler…"},{"编译","Build"},{"运行","Run"},{"▶  编译运行   F11","▶  Build & Run   F11"},
        {"GDB 调试","Debug"},{"停止","Stop"},{"独立运行窗口","Separate console"},{"启动终端","Terminal"},{"测试当前样例","Run sample"},{"发送输入结束符","Send EOF"},
        {"初始化仓库","Init"},{"状态","Status"},{"查看差异","Diff"},{"已暂存差异","Staged changes"},{"暂存当前文件","Stage file"},{"提交已暂存内容","Commit staged"},{"提交历史","Log"},
        {"缺省源…","Default source…"},{"加载 QSS 主题…","Load QSS…"},{"恢复默认主题","Restore theme"},{"洛谷题目…","Luogu…"},{"AI 修改当前文件…","AI edit…"},{"打开配置目录","Open config folder"},{"打开插件目录","Open plugins folder"}
    };
    for(auto a:w->findChildren<QAction*>())if(labels.contains(a->text()))a->setText(labels[a->text()]);
    for(auto m:w->findChildren<QMenu*>())if(labels.contains(m->title()))m->setTitle(labels[m->title()]);
    bottom->setTabText(0,"Terminal");bottom->setTabText(1,"Samples");
}
