#include "window.h"
void Window::refresh(){
    if(!editor())return;
    updateMirror();parseTimer.start(100);
    setWindowTitle((project.file.isEmpty()?tabs->tabText(tabs->currentIndex()):project.name)+" — Super Dev");
    tree->clear();
    auto group=new QTreeWidgetItem(tree,QStringList{project.file.isEmpty()?trUI("打开的文件","Open editors"):project.name+"   ·   DEV"});
    group->setIcon(0,glyph("folder","#629bff"));
    if(!workspace.isEmpty()){
        auto root=new QTreeWidgetItem(tree,QStringList{QFileInfo(workspace).fileName()});
        root->setIcon(0,glyph("folder","#629bff"));root->setData(0,Qt::UserRole,workspace);
        root->setData(0,Qt::UserRole+3,true);root->setChildIndicatorPolicy(QTreeWidgetItem::ShowIndicator);root->setExpanded(true);
    }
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
        item->setIcon(0,glyph("code","#629bff"));item->setData(0,Qt::UserRole,files[i]);item->setToolTip(0,files[i]);
        item->setData(0,Qt::UserRole+1,i);
    }
    group->setExpanded(true);if(workspace.isEmpty())tree->expandAll();
    auto c=editor()->textCursor();
    position->setText(QString("行 %1    列 %2      UTF-8    %3").arg(c.blockNumber()+1).arg(c.positionInBlock()+1).arg(editor()->crlf?"CRLF":"LF"));
    statusBar()->showMessage(project.file.isEmpty()?editor()->file:"项目   "+project.file);
}
void Window::add(QString path,QString text){
    auto e=new Editor;
    e->file=path;
    e->crlf=text.contains("\r\n");
    e->setPlainText(text);
    configureEditor(e);
    e->setProperty("ext",settings.value("defaultLang","C++")=="C"?".c":".cpp");
    auto title=path.isEmpty()?trUI("未命名%1","Untitled %1").arg(++serial)+e->property("ext").toString():QFileInfo(path).fileName();
    int idx=tabs->addTab(e,title);tabs->setTabToolTip(idx,path);tabs->setCurrentIndex(idx);
    connect(e->document(),&QTextDocument::modificationChanged,this,[this,e,title](bool changed){
        int i=tabs->indexOf(e);if(i>=0)tabs->setTabText(i,(e->file.isEmpty()?title:QFileInfo(e->file).fileName())+(changed?" •":""));
    });
    connect(e,&Editor::cursorPositionChanged,this,[this,e]{
        if(editor()!=e)return;
        auto c=e->textCursor();
        position->setText(QString("行 %1    列 %2      UTF-8    %3").arg(c.blockNumber()+1).arg(c.positionInBlock()+1).arg(e->crlf?"CRLF":"LF"));
    });
    if(path.isEmpty())e->jump(5,5);
    tabs->setTabIcon(idx,glyph("code","#508ff4"));
    e->setFocus();
}
void Window::open(QString path){
    QFileInfo info(path);path=info.absoluteFilePath();
    if(info.isFile()){
        auto recent=settings.value("recent").toStringList();recent.removeAll(path);recent.prepend(path);
        settings.setValue("recent",recent.mid(0,18));
    }
    if(info.suffix().toLower()=="dev"){
        Project p;auto codec=settings.value("codec","GB18030").toString();auto err=p.parse(path,codec);if(!err.isEmpty())return warn(err);
        if(settings.value("migrate",true).toBool()){
            auto failed=p.migrate(codec);if(!failed.isEmpty())warn("以下文件未能转码，已保留原件\n"+failed);
        }
        workspace.clear();
        project=p;refresh();startLanguage();
        for(auto src:p.units)if(QFile::exists(src)&&QStringList{"c","cpp","cc","cxx"}.contains(QFileInfo(src).suffix().toLower())){open(src);break;}
        return;
    }
    for(int i=0;i<tabs->count();i++)if(QFileInfo(editor(i)->file)==info){tabs->setCurrentIndex(i);return;}
    QFile f(path);if(!f.open(QFile::ReadOnly))return warn(f.errorString());
    auto bytes=f.readAll();
    if(bytes.contains('\0'))return warn("无法以文本打开二进制或 UTF-16 文件");
    if(!bytes.isValidUtf8()&&QMessageBox::question(this,"编码转换","按系统编码读取，保存时转为 UTF-8？")!=QMessageBox::Yes)return;
    bool initial=tabs->count()==1&&editor()->file.isEmpty()&&!editor()->document()->isModified();
    auto value=Project::decode(bytes,settings.value("codec","GB18030").toString());
    if(value.isNull()&&!bytes.isEmpty())return warn("无法解码，请先更改源编码");
    add(path,value);
    editor()->bom=bytes.startsWith("\xef\xbb\xbf");
    if(initial)closeTab(0);
}
bool Window::save(Editor *e,bool as){
    QString path=e->file;
    if(path.isEmpty()||as){
        path=QFileDialog::getSaveFileName(this,"保存",path.isEmpty()?folder()+"/main"+e->property("ext").toString():path,"C / C++ (*.cpp *.c *.h *.hpp);;所有文件 (*)");
        if(path.isEmpty())return false;
    }
    if(settings.value("trim").toBool()){
        auto c=e->textCursor();c.beginEditBlock();
        for(auto b=e->document()->begin();b.isValid();b=b.next()){
            auto t=b.text();auto n=t.size();while(n&&t[n-1].isSpace())--n;
            if(n<t.size()){c.setPosition(b.position()+n);c.movePosition(QTextCursor::EndOfBlock,QTextCursor::KeepAnchor);c.removeSelectedText();}
        }
        c.endEditBlock();
    }
    QSaveFile f(path);
    auto text=e->toPlainText();
    if(e->crlf)text.replace("\n","\r\n");
    auto bytes=text.toUtf8();if(e->bom)bytes.prepend("\xef\xbb\xbf");
    if(!f.open(QFile::WriteOnly)||f.write(bytes)!=bytes.size()||!f.commit()){warn(f.errorString());return false;}
    if(e->file!=path){breakpoints[path]=e->points;}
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
    if(pinned==e)pinned.clear();
    language.close(e->file);tabs->removeTab(i);e->deleteLater();
    if(!tabs->count())add({},defaultText());
    refresh();
}
void Window::closeEvent(QCloseEvent *e){
    for(int i=0;i<tabs->count();i++)if(!discard(editor(i)))return e->ignore();
    if(job.state()!=QProcess::NotRunning&&QMessageBox::question(this,"Super Dev","关闭窗口并结束当前任务？")!=QMessageBox::Yes)return e->ignore();
    shellProcess.disconnect(this);shellProcess.kill();job.disconnect(this);job.kill();settings.sync();e->accept();
}
