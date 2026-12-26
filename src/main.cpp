#include "window.h"
#include <QQuickWidget>
#ifdef HAVE_WEBVIEW
#include <QtWebView/QtWebView>
#endif
Window::Window(){
    QDir().mkpath(config+"themes");
    QDir().mkpath(home+"/plugins");
    QDir().mkpath(home+"/compilers");
    sourceTemplate=settings.value("template","#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n").toString();
    theme(settings.value("theme",":/ui/dark.qss").toString());
    resize(1220,800);
    auto bar=addToolBar("快捷操作");
    bar->setMovable(false);
    auto brand=new QQuickWidget;
    brand->setFixedSize(148,36);brand->setClearColor(Qt::transparent);
    brand->setResizeMode(QQuickWidget::SizeRootObjectToView);
    brand->setSource(QUrl("qrc:/ui/Brand.qml"));
    bar->addWidget(brand);
    auto file=menuBar()->addMenu("文件(&F)");
    bar->addAction(action(file,"新建","Ctrl+N",[this]{add({},defaultText());}));
    action(file,"新建项目…","Ctrl+Shift+N",[this]{newProject();});
    bar->addAction(action(file,"打开","Ctrl+O",[this]{
        auto paths=QFileDialog::getOpenFileNames(this,"打开",folder(),"源码和项目 (*.dev *.cpp *.h *.hpp *.c *.cc *.cxx *.rc *.s);;所有文件 (*)");
        for(auto p:paths) open(p);
    }));
    bar->addAction(action(file,"保存","Ctrl+S",[this]{save(editor());}));
    action(file,"另存为…","Ctrl+Shift+S",[this]{save(editor(),true);});
    action(file,"全部保存","Ctrl+Alt+S",[this]{saveAll();});
    action(file,"关闭","Ctrl+W",[this]{closeTab(tabs->currentIndex());});
    action(file,"关闭项目",{},[this]{project={};refresh();});
    auto edit=menuBar()->addMenu("编辑(&E)");
    action(edit,"查找","Ctrl+F",[this]{
        auto s=QInputDialog::getText(this,"查找","文本",QLineEdit::Normal,editor()->textCursor().selectedText());
        if(!s.isEmpty()){settings.setValue("find",s); if(!editor()->find(s)){editor()->moveCursor(QTextCursor::Start);editor()->find(s);}}
    });
    action(edit,"查找下一个","F3",[this]{editor()->find(settings.value("find").toString());});
    action(edit,"全部替换","Ctrl+H",[this]{
        auto s=QInputDialog::getText(this,"替换","查找文本");
        if(s.isEmpty())return;
        bool ok;
        auto t=QInputDialog::getText(this,"替换","替换为",QLineEdit::Normal,{},&ok);
        if(ok){auto c=editor()->textCursor();c.select(QTextCursor::Document);c.insertText(editor()->toPlainText().replace(s,t));}
    });
    action(edit,"转到行","Ctrl+G",[this]{editor()->jump(QInputDialog::getInt(this,"转到行","行号",1,1,editor()->blockCount()));});
    action(edit,"切换行注释","Ctrl+/",[this]{
        auto c=editor()->textCursor();
        int first=editor()->document()->findBlock(c.selectionStart()).blockNumber();
        int last=editor()->document()->findBlock(c.selectionEnd()).blockNumber();
        c.beginEditBlock();
        for(int i=first;i<=last;i++){
            c.setPosition(editor()->document()->findBlockByNumber(i).position());
            if(c.block().text().startsWith("//")){c.deleteChar();c.deleteChar();}else c.insertText("//");
        }
        c.endEditBlock();
    });
    auto view=menuBar()->addMenu("视图(&V)");
    action(view,"资源管理器","Ctrl+B",[this]{side->setVisible(side->isHidden());});
    action(view,"输出面板","Ctrl+J",[this]{bottom->setVisible(bottom->isHidden());});
    action(view,"全屏","Ctrl+Shift+F11",[this]{isFullScreen()?showNormal():showFullScreen();});
    auto run=menuBar()->addMenu("运行(&R)");
    bar->addSeparator();
    auto spacer=new QWidget;
    spacer->setSizePolicy(QSizePolicy::Expanding,QSizePolicy::Preferred);
    bar->addWidget(spacer);
    auto registerCompiler=[this](QString path,QString label){
        if(!path.isEmpty()&&QFileInfo(path).isExecutable()&&compiler->findData(path)<0)compiler->addItem(label,path);
    };
    QDir root(home+"/compilers");
    for(auto d:root.entryList(QDir::Dirs|QDir::NoDotAndDotDot))
        for(QString name:{"g++","clang++"})
            registerCompiler(QStandardPaths::findExecutable(name,{root.filePath(d+"/bin")}),d+" · "+name);
    for(QString n:{"g++","clang++"}) registerCompiler(QStandardPaths::findExecutable(n),"系统 · "+n);
    for(auto path:settings.value("extra").toStringList()){
        auto dir=QFileInfo(path).dir();dir.cdUp();registerCompiler(path,dir.dirName()+" · "+QFileInfo(path).completeBaseName());
    }
    compiler->setCurrentIndex(qMax(0,compiler->findData(settings.value("compiler"))));
    compiler->setMaximumWidth(244);compiler->setToolTip(compiler->currentData().toString());
    connect(compiler,&QComboBox::currentIndexChanged,this,[this]{compiler->setToolTip(compiler->currentData().toString());settings.setValue("compiler",compiler->currentData());});
    action(run,"添加编译器…",{},[this,registerCompiler]{
        auto path=QFileDialog::getOpenFileName(this,"选择 g++ 或 clang++");
        if(path.isEmpty())return;
        registerCompiler(path,path);
        auto list=settings.value("extra").toStringList();list<<path;list.removeDuplicates();settings.setValue("extra",list);
        compiler->setCurrentIndex(compiler->findData(path));
    });
    standard->addItems({"gnu++11","gnu++14","gnu++17","gnu++20","gnu++23","gnu++26","c++17","c++20","c++23"});
    standard->setCurrentText(settings.value("std","gnu++20").toString());
    connect(standard,&QComboBox::currentTextChanged,this,[this](QString s){settings.setValue("std",s);});
    bar->addWidget(compiler);bar->addWidget(standard);
    bar->addAction(action(run,"编译","F9",[this]{build(0);}));
    action(run,trUI("语法检查","Check syntax"),"Ctrl+F9",[this]{build(5);});
    action(run,trUI("全部重新编译","Rebuild all"),"F4",[this]{build(0);});
    action(run,trUI("运行参数…","Run arguments…"),{},[this]{
        bool ok;
        auto value=QInputDialog::getText(this,"Arguments","Command line",QLineEdit::Normal,project.file.isEmpty()?settings.value("arguments").toString():project.get("commandline"),&ok);
        if(!ok)return;
        if(project.file.isEmpty())settings.setValue("arguments",value);
        else{project.data["project/commandline"]=value;auto err=project.save();if(!err.isEmpty())warn(err);}
    });
    action(run,"运行","F10",[this]{build(1);});
    auto go=action(run,"▶  编译运行   F11","F11",[this]{build(2);});
    bar->addAction(go);bar->widgetForAction(go)->setObjectName("run");
    action(run,"GDB 调试","F5",[this]{build(3);});
    bar->addAction(action(run,"停止","Shift+F5",[this]{if(shellView&&bottom->currentWidget()==shellView){shellProcess.kill();return;}queue.clear();job.kill();}));
    external=action(run,"独立运行窗口",{},[this]{settings.setValue("external",external->isChecked());});
    external->setCheckable(true);external->setChecked(settings.value("external").toBool());
    action(run,"启动终端","Ctrl+\x60",[this]{shell();});
    auto panels=new QSplitter;
    auto work=new QSplitter(Qt::Vertical);
    panels->addWidget(side);panels->addWidget(work);panels->setStretchFactor(1,1);
    split->addWidget(tabs);work->addWidget(split);work->addWidget(bottom);work->setStretchFactor(0,1);
    panels->setSizes({230,990});work->setSizes({540,180});
    setCentralWidget(panels);
    tree->setHeaderHidden(true);
    connect(tree,&QTreeWidget::itemActivated,this,[this](QTreeWidgetItem *item){
        auto path=item->data(0,Qt::UserRole).toString();
        if(QFileInfo(path).isDir())return;
        if(!path.isEmpty())open(path);
        else if(item->data(0,Qt::UserRole+1).isValid())tabs->setCurrentIndex(item->data(0,Qt::UserRole+1).toInt());
    });
    tabs->setMovable(true);tabs->setTabsClosable(true);
    connect(tabs,&QTabWidget::tabCloseRequested,this,&Window::closeTab);
    connect(tabs,&QTabWidget::currentChanged,this,&Window::refresh);
    auto console=new QWidget;
    auto layout=new QVBoxLayout(console);layout->setContentsMargins(6,0,6,4);
    log->setReadOnly(true);log->setMaximumBlockCount(10000);
    log->setFont(QFontDatabase::systemFont(QFontDatabase::FixedFont));
    layout->addWidget(log);
    bottom->addTab(console,"输出  /  终端");
    samples();
    action(run,"测试当前样例","Ctrl+F11",[this]{build(4);});
    action(run,"发送输入结束符","Ctrl+D",[this]{if(shellView&&bottom->currentWidget()==shellView)shellProcess.closeWriteChannel();else job.closeWriteChannel();});
    statusBar()->addPermanentWidget(position);
    job.setProcessChannelMode(QProcess::MergedChannels);
    connect(&job,&QProcess::readyRead,this,[this]{
        auto bytes=job.readAll();
        if(judging){
            actual+=bytes;
            if(actual.size()>1024*1024){job.kill();return;}
        }
        auto text=bytes.isValidUtf8()?QString::fromUtf8(bytes):QString::fromLocal8Bit(bytes);
        print(text);
        if(QFileInfo(job.program()).fileName().startsWith("gdb"))onDebugOutput(text);
    });
    connect(&job,&QProcess::errorOccurred,this,[this](auto err){
        if(err==QProcess::FailedToStart){queue.clear();judging=false;limit.stop();print(job.errorString()+"\n");}
    });
    connect(&job,&QProcess::finished,this,[this](int code,QProcess::ExitStatus status){
        if(judging){
            limit.stop();judging=false;
            auto normalize=[](QString s){return s.replace("\r\n","\n").trimmed();};
            bool ok=!code&&status==QProcess::NormalExit&&normalize(QString::fromUtf8(actual))==normalize(answer);
            print(ok?"\n✓ 样例通过":"\n× 样例未通过，期望输出\n"+answer);
        }
        if(!judging)updateProblems(log->toPlainText());
        if(code||status==QProcess::CrashExit) queue.clear();
        if(queue.isEmpty()) print(QString("\n[进程结束，退出码 %1]\n").arg(code));
        else next();
    });
    problems->setHeaderLabels({trUI("诊断","Diagnostics"),trUI("文件","File"),trUI("行","Line")});
    problems->header()->setSectionResizeMode(0,QHeaderView::Stretch);
    bottom->addTab(problems,trUI("问题","Problems"));
    setupWorkspace(view,run);
    extras(file,edit,view);
    bar->addSeparator();bar->addAction(glyph("split"),trUI("分栏","Split"),this,&Window::splitEditor);
    tools();
    add({},defaultText());
    print(trUI("F11  编译运行    ·    Ctrl + 反引号  启动 Shell    ·    Ctrl + Shift + P  命令面板\n","F11  Build & Run    ·    Ctrl + backtick  Shell    ·    Ctrl + Shift + P  Command palette\n"));
    for(auto a:findChildren<QAction*>())if(!a->shortcut().isEmpty()){
        if(a->objectName().isEmpty())a->setObjectName(a->shortcut().toString().toUtf8().toHex());
        a->setShortcut(QKeySequence(settings.value("keys/"+a->objectName(),a->shortcut().toString()).toString()));
    }
    connect(compiler,&QComboBox::currentIndexChanged,this,&Window::startLanguage);
    connect(standard,&QComboBox::currentIndexChanged,this,&Window::startLanguage);
    applySettings();
    if(english)translateUi(this);
    if(!QFileInfo(config).isWritable()) warn("配置目录不可写，请将程序移到可写目录。");
}
int main(int argc,char **argv){
#ifdef HAVE_WEBVIEW
    QtWebView::initialize();
#endif
    QApplication app(argc,argv);
    app.setStyle("Fusion");app.setWindowIcon(QIcon(":/ui/superdev.svg"));
    Window w;
    auto args=app.arguments().mid(1);
    bool test=args.removeAll("--smoke");
    for(auto path:args)w.open(path);
    w.show();
    if(!test)w.firstRun();
    if(test)QTimer::singleShot(300,&w,&Window::smoke);
    return app.exec();
}
