#include "window.h"
#include <QtNetwork>
void Window::configureCompiler(QString path){
    path=QDir::fromNativeSeparators(path.trimmed());
    if(!QFileInfo(path).isFile()||!QFileInfo(path).isExecutable())return warn("无法使用该编译器\n"+path);
    auto i=compiler->findData(path);
    if(i<0){
        auto name=QFileInfo(path).dir();name.cdUp();
        compiler->addItem(name.dirName()+" · "+QFileInfo(path).completeBaseName(),path);
        auto extra=settings.value("extra").toStringList();extra<<path;extra.removeDuplicates();settings.setValue("extra",extra);
    }
    compiler->setCurrentIndex(compiler->findData(path));settings.setValue("compiler",path);settings.sync();
}
void Window::showFirstRun(){
    QDialog dlg(this);dlg.setWindowTitle("Super Dev");dlg.setMinimumWidth(615);
    auto layout=new QVBoxLayout(&dlg);layout->setContentsMargins(32,28,32,28);layout->setSpacing(15);
    auto title=new QLabel(trUI("欢迎使用 Super Dev","Welcome to Super Dev"));title->setObjectName("hero");layout->addWidget(title);
    auto hint=new QLabel(trUI("选择 C/C++ 工具链。稍后也可以从「项目」菜单重新配置。","Choose a C/C++ toolchain. You can change it in Project later."));
    hint->setObjectName("muted");layout->addWidget(hint);
    auto chooser=new QComboBox;chooser->setEditable(true);chooser->setMinimumContentsLength(30);
    chooser->setSizeAdjustPolicy(QComboBox::AdjustToMinimumContentsLengthWithIcon);
    for(int i=0;i<compiler->count();i++)chooser->addItem(compiler->itemData(i).toString());
#ifdef Q_OS_WIN
    auto roots=QDir::drives();
    for(auto disk:roots){
        auto root=disk.absoluteFilePath();
        QStringList dirs{root+"mingw64/bin",root+"msys64/ucrt64/bin",root+"msys64/mingw64/bin"};
        QDir qt(root+"Qt/Tools");
        for(auto d:qt.entryList({"mingw*_64"},QDir::Dirs,QDir::Name|QDir::Reversed))dirs.prepend(qt.filePath(d+"/bin"));
        for(auto path:dirs)if(QFileInfo::exists(path+"/g++.exe")&&chooser->findText(path+"/g++.exe")<0)chooser->addItem(path+"/g++.exe");
    }
#endif
    if(compiler->currentIndex()>=0)chooser->setCurrentText(compiler->currentData().toString());
    auto row=new QHBoxLayout;row->addWidget(chooser,1);auto browse=new QPushButton(trUI("浏览…","Browse…"));row->addWidget(browse);layout->addLayout(row);
    connect(browse,&QPushButton::clicked,&dlg,[&]{auto p=QFileDialog::getOpenFileName(&dlg,"g++ / clang++");if(!p.isEmpty())chooser->setEditText(p);});
    auto status=new QLabel;status->setWordWrap(true);layout->addWidget(status);
    auto inspect=[&]{
        QProcess p;p.start(chooser->currentText(),{"--version"});
        if(!p.waitForFinished(2500)||p.exitCode()!=0)status->setText(trUI("请选择有效的 g++ 或 clang++。","Select a working g++ or clang++."));
        else status->setText(QString::fromUtf8(p.readAllStandardOutput()).section('\n',0,0));
    };
    connect(chooser,&QComboBox::activated,&dlg,[&]{inspect();});
    connect(chooser->lineEdit(),&QLineEdit::editingFinished,&dlg,inspect);
    if(chooser->count())inspect();
    auto actions=new QHBoxLayout;auto later=new QPushButton(trUI("稍后配置","Skip for now"));auto use=new QPushButton(trUI("使用此工具链","Use toolchain"));use->setDefault(true);
    actions->addWidget(later);actions->addStretch();actions->addWidget(use);
    connect(later,&QPushButton::clicked,&dlg,&QDialog::reject);
    connect(use,&QPushButton::clicked,&dlg,[&]{
        if(!QFileInfo(chooser->currentText()).isFile())return inspect();
        QProcess p;p.start(chooser->currentText(),{"--version"});
        if(!p.waitForFinished(3500)||p.exitCode()!=0)return inspect();
        configureCompiler(chooser->currentText());dlg.accept();
    });
#ifdef Q_OS_WIN
    auto providers=new QComboBox;
    providers->addItems({"WinLibs   ·   GCC 16.2   ·   276 MB","WinLibs   ·   GCC 16.2 + LLVM 23.1   ·   424 MB","LLVM-MinGW 20261215   ·   191 MB"});
    layout->addWidget(providers);
    auto download=new QPushButton(trUI("从官方发布页下载并解压","Download and extract official release"));
    layout->addWidget(download);
    auto details=new QLabel;
    auto updateSource=[=]{details->setText((providers->currentIndex()==2?QString("github.com/mstorsjo/llvm-mingw"):QString("github.com/brechtsanders/winlibs_mingw"))+"   ·   x64   ·   UCRT   ·   SHA-256");};
    connect(providers,&QComboBox::currentIndexChanged,&dlg,updateSource);updateSource();
    details->setObjectName("muted");layout->addWidget(details);
    auto progress=new QProgressBar;layout->addWidget(progress);progress->hide();
    QTemporaryDir stage(home+"/compilers/.download-XXXXXX");
    QNetworkAccessManager net;
    connect(download,&QPushButton::clicked,&dlg,[&]{
        if(!stage.isValid())return warn("下载目录不可写");
        auto fail=[=](QString msg){providers->setEnabled(true);status->setText(msg);download->setEnabled(true);use->setEnabled(true);progress->hide();};
        auto zip=stage.filePath("toolchain.zip");
        auto archive=new QFile(zip,&dlg);
        if(!archive->open(QFile::WriteOnly))return fail(archive->errorString());
        auto hash=std::make_shared<QCryptographicHash>(QCryptographicHash::Sha256);
        download->setDisabled(true);use->setDisabled(true);progress->show();progress->setRange(0,100);
        providers->setDisabled(true);
        int selected=providers->currentIndex();
        const QString base="https://github.com/brechtsanders/winlibs_mingw/releases/download/16.2.0posix-23.1.3-14.0.0-ucrt-r3/";
        const QStringList urls{
            base+"winlibs-x86_64-posix-seh-gcc-16.2.0-mingw-w64ucrt-14.0.0-r3.zip",
            base+"winlibs-x86_64-posix-seh-gcc-16.2.0-llvm-23.1.3-mingw-w64ucrt-14.0.0-r3.zip",
            "https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-x86_64.zip"};
        const QList<QByteArray> hashes{
            "3c69305081e4a647144339a936244fcf7d3d9e558319e1ad7be2cd2886d4b6a1",
            "1f04e482797dc5f71fe2875cf2b743bfb9f5fd1de0955fdd3118438c0432ba5f",
            "3a8a99a53ba23f48e8f9c41214e3170a97aeb1b0b7d9dd2eb4e2c514669a2797"};
        QNetworkRequest req{QUrl(urls[selected])};
        req.setTransferTimeout(60000);
        auto r=net.get(req);
        connect(r,&QNetworkReply::readyRead,&dlg,[=]{auto b=r->readAll();hash->addData(b);if(archive->write(b)!=b.size())r->abort();});
        connect(r,&QNetworkReply::downloadProgress,&dlg,[=](qint64 n,qint64 total){if(total>0)progress->setValue(100*n/total);});
        auto path=stage.path();
        connect(r,&QNetworkReply::finished,&dlg,[=,this,&dlg]{
            archive->close();
            if(r->error()!=QNetworkReply::NoError)return fail(r->errorString());
            if(hash->result().toHex()!=hashes[selected])return fail("SHA-256 mismatch");
            progress->setRange(0,0);status->setText(trUI("正在解压…","Extracting…"));
            auto extract=new QProcess(&dlg);
            connect(extract,&QProcess::errorOccurred,&dlg,[=]{fail(extract->errorString());});
            connect(extract,&QProcess::finished,&dlg,[=,this](int code){
                auto dest=home+"/compilers/"+QStringList{"WinLibs-GCC16","WinLibs-GCC16-LLVM23","llvm-mingw-20261215"}.at(selected);
                auto source=path+(selected==2?"/llvm-mingw-20261215-ucrt-x86_64":"/mingw64");
                auto binary=selected==2?"/bin/clang++.exe":"/bin/g++.exe";
                if(code||!QFileInfo::exists(source+binary)||!QDir().rename(source,dest))return fail("解压失败或同名目录已存在");
                chooser->setEditText(dest+binary);progress->hide();use->setEnabled(true);status->setText(providers->currentText());
            });
            extract->start(qEnvironmentVariable("SystemRoot")+"/System32/tar.exe",{"-xf",zip,"-C",path});
        });
    });
#else
    layout->addWidget(new QLabel("LLVM  ·  https://releases.llvm.org/    GCC  ·  https://gcc.gnu.org/"));
#endif
    layout->addLayout(actions);
    dlg.exec();settings.setValue("guided",true);settings.sync();
}
