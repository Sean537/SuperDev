#include "window.h"
QStringList Window::projectSources()const{
    auto files=project.units;
    for(int i=0;i<tabs->count();i++)files<<editor(i)->file;
    files.removeDuplicates();return files;
}
void Window::configureEditor(Editor* e){
    e->configure(settings);e->points=breakpoints.value(e->file);
    e->toggle=[this,e](int n){toggleBreakpoint(e,n);};
    e->semantic=[this,e](QString method){
        language.request(e,method,[e,method](QJsonValue v){
            if(method=="signatureHelp")e->showSignature(v);else e->showCompletion(v);
        });
    };
    e->navigate=[this,e](bool impl){navigate(e,impl);};
    e->zoomed=[this](int n){
        settings.setValue("size",n);
        for(int i=0;i<tabs->count();i++)editor(i)->configure(settings);
        updateMirror();
    };
    connect(e,&Editor::textChanged,this,[this]{parseTimer.start(300);});
    parseTimer.start(1);
}
void Window::symbols(){
    if(!editor())return;
    symbolIndex.clear();outline->clear();
    static const QRegularExpression func(R"rx(^\s*(?:(?:template\s*<[^>]+>)\s*)?((?:[\w:~<>,*&]+\s+)+[*&]*([\w:~]+)\s*\([^;{}]*\)\s*(?:const\s*)?(?:noexcept\s*)?)([;{]?))rx");
    static const QRegularExpression decl(R"rx(^\s*(?:static\s+|const\s+|constexpr\s+)*(?:class|struct|enum|namespace|using|int|auto|float|double|bool|char|long long|long|short|unsigned|(?:std::)?(?:vector|pair|set|map|string)(?:<.*?>)?)\s+[*&]*(\w+)\s*([;={\[,]|$))rx");
    for(auto path:projectSources()){
        QString text;
        bool found=false;
        for(int i=0;i<tabs->count();++i)if(editor(i)->file==path){
            auto source=path.isEmpty()?editor():editor(i);text=source->toPlainText();found=true;break;
        }
        if(!found&&QFileInfo(path).size()<2000000)text=textFile(path);
        if(text.isEmpty())continue;
        auto rows=text.split('\n');
        QTreeWidgetItem *group=nullptr;
        for(int line=0;line<rows.size();++line){
            auto t=rows[line].trimmed();
            if(t.size()>1000||t.startsWith("return ")||t.startsWith("//"))continue;
            auto m=func.match(t);
            bool fn=m.hasMatch();
            if(!fn)m=decl.match(t);
            if(!m.hasMatch())continue;
            auto name=m.captured(fn?2:1).section("::",-1);
            auto display=(fn?m.captured(1):t).simplified();
            auto kind=fn&&m.captured(3)==";"?"decl":"body";
            symbolIndex<<QStringList{name,display,path,QString::number(line+1),kind}.join('\t');
            if(!group)group=new QTreeWidgetItem(outline,QStringList{path.isEmpty()?tabs->tabText(tabs->currentIndex()):QFileInfo(path).fileName()});
            auto item=new QTreeWidgetItem(group,QStringList{name+(fn?"( )":"")});
            item->setIcon(0,glyph(fn?"symbol":"file","#76aaff"));item->setToolTip(0,display);
            item->setData(0,Qt::UserRole,path);item->setData(0,Qt::UserRole+1,line+1);
        }
    }
    outline->expandAll();
    editor()->index(symbolIndex);language.sync(editor());
}
void Window::startLanguage(){
    auto bundled=QStandardPaths::findExecutable("clangd",{QFileInfo(compiler->currentData().toString()).absolutePath()});
    auto tool=settings.value("clangd",bundled.isEmpty()?Language::detect():bundled).toString();
    QStringList flags{"-std="+standard->currentText()};
    flags+=QProcess::splitCommand(settings.value("flags/cppcompiler").toString());
    for(auto dir:project.get("includes").split(QRegularExpression("[;,]"),Qt::SkipEmptyParts))flags<<"-I"+project.path(dir);
    language.configure(tool,compiler->currentData().toString(),folder(),flags);
    parseTimer.start(650);
}
void Window::navigate(Editor *e,bool impl){
    if(!language.request(e,impl?"definition":"declaration",[this,e,impl](QJsonValue value){
        if(e!=editor())return;
        auto target=value.isArray()?value.toArray().at(0).toObject():value.toObject();
        auto path=QUrl(target["uri"].toString()).toLocalFile();
        if(!QFileInfo(path).isFile())return fallbackNavigation(e,impl);
        auto pos=target["range"].toObject()["start"].toObject();
        open(path);if(editor()->file==path)editor()->jump(pos["line"].toInt()+1,pos["character"].toInt()+1);
    }))fallbackNavigation(e,impl);
}
void Window::fallbackNavigation(Editor *e,bool impl){
    auto c=e->textCursor();c.select(QTextCursor::WordUnderCursor);
    auto name=c.selectedText();symbols();
    QStringList best;
    for(auto row:symbolIndex){
        auto a=row.split('\t');
        if(a[0]!=name)continue;
        if(best.isEmpty())best=a;
        if(a[4]==(impl?"body":"decl")){best=a;break;}
    }
    if(best.isEmpty())return statusBar()->showMessage("未找到符号  "+name,3000);
    if(!best[2].isEmpty())open(best[2]);
    editor()->jump(best[3].toInt());
}
void Window::toggleBreakpoint(Editor* e,int line){
    if(e->file.isEmpty()&&!save(e))return;
    bool remove=e->points.contains(line);
    if(remove)e->points.remove(line);else e->points.insert(line);
    breakpoints[e->file]=e->points;e->repaintMarks();
    if(job.state()==QProcess::Running&&QFileInfo(job.program()).fileName().startsWith("gdb"))
        debugStep(QString(remove?"clear '%1':%2":"break '%1':%2").arg(e->file).arg(line));
    debugTree->clear();
    for(auto it=breakpoints.cbegin();it!=breakpoints.cend();++it)for(auto n:it.value()){
        auto item=new QTreeWidgetItem(debugTree,QStringList{"●  "+QFileInfo(it.key()).fileName(),QString::number(n)});
        item->setData(0,Qt::UserRole,it.key());item->setData(0,Qt::UserRole+1,n);
    }
}
void Window::debugStep(QString cmd){
    if(job.state()!=QProcess::Running||!QFileInfo(job.program()).fileName().startsWith("gdb"))return;
    job.write((cmd+"\ninfo locals\n").toUtf8());
}
void Window::onDebugOutput(QString text){
    debugBuffer+=text;
    int end=0;
    while((end=debugBuffer.indexOf("(gdb)"))>=0){
        auto block=debugBuffer.left(end);debugBuffer.remove(0,end+5);
        auto at=QRegularExpression(" at ([^\\r\\n]+):(\\d+)").match(block);
        if(at.hasMatch()){
            auto path=QDir(job.workingDirectory()).absoluteFilePath(at.captured(1).replace('\\','/'));
            if(QFileInfo::exists(path)){
                for(int i=0;i<tabs->count();++i){editor(i)->stopped=0;editor(i)->repaintMarks();}
                open(path);editor()->stopped=at.captured(2).toInt();editor()->jump(editor()->stopped);editor()->repaintMarks();
            }
        }
        if(block.contains(" = ")||block.contains("No locals")){
            debugTree->clear();
            for(auto row:block.split('\n'))if(row.contains(" = "))
                new QTreeWidgetItem(debugTree,QStringList{row.section(" = ",0,0).trimmed(),row.section(" = ",1).trimmed()});
        }
    }
}
void Window::updateProblems(QString text){
    static const QRegularExpression diag(R"rx(^(.+?):(\d+):(\d+):\s*(.*)$)rx",QRegularExpression::MultilineOption);
    auto i=diag.globalMatch(text);
    while(i.hasNext()){
        auto m=i.next();
        auto item=new QTreeWidgetItem(problems,QStringList{m.captured(4),QFileInfo(m.captured(1)).fileName(),m.captured(2)});
        item->setData(0,Qt::UserRole,QDir(job.workingDirectory()).absoluteFilePath(m.captured(1)));
        item->setData(0,Qt::UserRole+1,m.captured(2).toInt());item->setData(0,Qt::UserRole+2,m.captured(3).toInt());
    }
    bottom->setTabText(bottom->indexOf(problems),trUI("问题","Problems")+QString("  %1").arg(problems->topLevelItemCount()));
}
