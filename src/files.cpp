#include "window.h"
void Window::refresh(){
    if(!editor())return;
    setWindowTitle((project.file.isEmpty()?tabs->tabText(tabs->currentIndex()):project.name)+" — Super Dev");
    tree->clear();
    auto group=new QTreeWidgetItem(tree,QStringList{project.file.isEmpty()?"打开的文件":project.name+"   ·   DEV"});
    QStringList files=project.units;
    if(project.file.isEmpty())for(int i=0;i<tabs->count();i++) files<<editor(i)->file;
    QMap<QString,QTreeWidgetItem*> folders;
    folders[""]=group;
    for(int i=0;i<files.size();i++){
        QString dir;
        for(auto sub:project.data.value(QString("unit%1/folder").arg(i+1)).split('/',Qt::SkipEmptyParts)){
            auto parent=folders[dir];dir+="/"+sub;
            if(!folders.contains(dir)) folders[dir]=new QTreeWidgetItem(parent,QStringList{sub});
        }
        auto item=new QTreeWidgetItem(folders[dir],QStringList{files[i].isEmpty()?tabs->tabText(i):QFileInfo(files[i]).fileName()});
        item->setData(0,Qt::UserRole,files[i]);item->setToolTip(0,files[i]);
        item->setData(0,Qt::UserRole+1,i);
    }
    tree->expandAll();
    auto c=editor()->textCursor();
    position->setText(QString("行 %1    列 %2      UTF-8    %3").arg(c.blockNumber()+1).arg(c.positionInBlock()+1).arg(editor()->crlf?"CRLF":"LF"));
    statusBar()->showMessage(project.file.isEmpty()?editor()->file:"项目   "+project.file);
}
void Window::add(QString path,QString text){
    auto e=new Editor;
    e->file=path;
    e->crlf=text.contains("\r\n");
    e->setPlainText(text);
    auto title=path.isEmpty()?QString("未命名%1.cpp").arg(++serial):QFileInfo(path).fileName();
    int idx=tabs->addTab(e,title);tabs->setTabToolTip(idx,path);tabs->setCurrentIndex(idx);
    connect(e->document(),&QTextDocument::modificationChanged,this,[this,e,title](bool changed){
        int i=tabs->indexOf(e);if(i>=0)tabs->setTabText(i,(e->file.isEmpty()?title:QFileInfo(e->file).fileName())+(changed?" •":""));
    });
    connect(e,&Editor::cursorPositionChanged,this,[this,e]{
        if(editor()!=e)return;
        auto c=e->textCursor();
        position->setText(QString("行 %1    列 %2      UTF-8    %3").arg(c.blockNumber()+1).arg(c.positionInBlock()+1).arg(e->crlf?"CRLF":"LF"));
    });
    if(path.isEmpty()) e->jump(5,5);
    e->setFocus();
}
void Window::open(QString path){
    QFileInfo info(path);path=info.absoluteFilePath();
    if(info.suffix().toLower()=="dev"){
        Project p;auto err=p.parse(path);if(!err.isEmpty())return warn(err);
        project=p;refresh();
        for(auto src:p.units)if(QFile::exists(src)&&QStringList{"c","cpp","cc","cxx"}.contains(QFileInfo(src).suffix().toLower())){open(src);break;}
        return;
    }
    for(int i=0;i<tabs->count();i++)if(QFileInfo(editor(i)->file)==info){tabs->setCurrentIndex(i);return;}
    QFile f(path);if(!f.open(QFile::ReadOnly))return warn(f.errorString());
    auto bytes=f.readAll();
    if(bytes.contains('\0'))return warn("无法以文本打开二进制或 UTF-16 文件");
    if(!bytes.isValidUtf8()&&QMessageBox::question(this,"编码转换","按系统编码读取，保存时转为 UTF-8？")!=QMessageBox::Yes)return;
    bool initial=tabs->count()==1&&editor()->file.isEmpty()&&!editor()->document()->isModified();
    add(path,bytes.isValidUtf8()?QString::fromUtf8(bytes):QString::fromLocal8Bit(bytes));
    editor()->bom=bytes.startsWith("\xef\xbb\xbf");
    if(initial)closeTab(0);
}
bool Window::save(Editor *e,bool as){
    QString path=e->file;
    if(path.isEmpty()||as){
        path=QFileDialog::getSaveFileName(this,"保存",path.isEmpty()?folder()+"/main.cpp":path,"C++ (*.cpp);;所有文件 (*)");
        if(path.isEmpty())return false;
    }
    QSaveFile f(path);
    auto text=e->toPlainText();
    if(e->crlf)text.replace("\n","\r\n");
    auto bytes=text.toUtf8();if(e->bom)bytes.prepend("\xef\xbb\xbf");
    if(!f.open(QFile::WriteOnly)||f.write(bytes)!=bytes.size()||!f.commit()){warn(f.errorString());return false;}
    e->file=path;e->document()->setModified(false);
    int i=tabs->indexOf(e);tabs->setTabText(i,QFileInfo(path).fileName());tabs->setTabToolTip(i,path);
    refresh();return true;
}
bool Window::saveAll(){
    for(int i=0;i<tabs->count();i++)if(editor(i)->document()->isModified()&&!save(editor(i)))return false;
    return true;
}
bool Window::discard(Editor *e){
    if(!e->document()->isModified())return true;
    auto r=QMessageBox::question(this,"保存更改",tabs->tabText(tabs->indexOf(e)),QMessageBox::Save|QMessageBox::Discard|QMessageBox::Cancel);
    return r==QMessageBox::Discard||(r==QMessageBox::Save&&save(e));
}
void Window::closeTab(int i){
    auto e=editor(i);if(!e||!discard(e))return;
    tabs->removeTab(i);e->deleteLater();
    if(!tabs->count())add({},sourceTemplate);
    refresh();
}
void Window::closeEvent(QCloseEvent *e){
    for(int i=0;i<tabs->count();i++)if(!discard(editor(i)))return e->ignore();
    job.disconnect(this);job.kill();settings.sync();e->accept();
}
void Window::newProject(){
    auto path=QFileDialog::getSaveFileName(this,"新建控制台项目",folder()+"/Contest.dev","Dev-C++ (*.dev)");
    if(path.isEmpty())return;
    if(!path.endsWith(".dev",Qt::CaseInsensitive))path+=".dev";
    auto dir=QFileInfo(path).absolutePath();
    auto files=QFileDialog::getOpenFileNames(this,"选择项目文件，取消则创建 main.cpp",dir,"源码 (*.cpp *.c *.h *.hpp *.rc *.cc *.cxx)");
    if(files.isEmpty()){
        QFile main(dir+"/main.cpp");
        if(!main.open(QFile::WriteOnly|QFile::NewOnly))return warn("无法创建 main.cpp，请选择已有文件或空目录");
        if(main.write(sourceTemplate.toUtf8())<0)return warn(main.errorString());
        files<<main.fileName();
    }
    QSaveFile f(path);
    if(!f.open(QFile::WriteOnly))return warn(f.errorString());
    QString s="[Project]\nName="+QFileInfo(path).completeBaseName()+"\nVer=2\nType=1\nIsCpp=1\nUnitCount="+QString::number(files.size())+"\n";
    int i=0;
    for(auto src:files){
        auto ext=QFileInfo(src).suffix().toLower();
        QString enabled=ext.startsWith('h')?"0":"1";
        s+=QString("\n[Unit%1]\nFileName=%2\nCompileCpp=%3\nCompile=%4\nLink=%4\nPriority=1000\n").arg(++i).arg(QDir::toNativeSeparators(QDir(dir).relativeFilePath(src))).arg(ext=="c"?0:1).arg(enabled);
    }
    f.write(s.replace("\n","\r\n").toUtf8());
    if(!f.commit())return warn(f.errorString());
    open(path);
}
