#include "window.h"

class HistoryDelegate final : public QStyledItemDelegate {
public:
    using QStyledItemDelegate::QStyledItemDelegate;
    QSize sizeHint(const QStyleOptionViewItem &option,const QModelIndex &index) const override{
        auto size=QStyledItemDelegate::sizeHint(option,index);
        if(!index.data(Qt::UserRole+4).toString().isEmpty())size.setHeight(48);
        return size;
    }
    void paint(QPainter *p,const QStyleOptionViewItem& option,const QModelIndex &index) const override{
        auto hash=index.data(Qt::UserRole+4).toString();
        if(hash.isEmpty())return QStyledItemDelegate::paint(p,option,index);
        p->save();p->setRenderHint(QPainter::Antialiasing);
        auto rect=option.rect;
        bool selected=option.state&QStyle::State_Selected;
        if(selected||option.state&QStyle::State_MouseOver)p->fillRect(rect,selected?option.palette.highlight():option.palette.alternateBase());
        const QList<QColor> colors{QColor("#579cff"),QColor("#29b986"),QColor("#bf89ef"),QColor("#fa9964")};
        auto lanes=index.data(Qt::UserRole+5).toString();auto x=rect.left()+7;
        for(int i=0;i<lanes.size();i++){
            QChar ch=lanes[i];int px=x+i*7;
            QColor color=colors[(i/2)%colors.size()];p->setPen(QPen(color,2));
            if(ch=='|'||ch=='*')p->drawLine(px,rect.top(),px,rect.bottom()+1);
            if(ch=='*'){p->setBrush(index.row()==0?color:option.palette.base().color());p->drawEllipse(QPoint(px,rect.center().y()),4,4);}
        }
        x+=qMax(1,int(lanes.size()))*7+6;
        auto font=option.font;font.setPixelSize(13);p->setFont(font);
        p->setPen(selected?Qt::white:option.palette.text().color());
        auto width=qMax(1,rect.right()-x-6);
        p->drawText(QRect(x,rect.top()+3,width,21),Qt::AlignVCenter,p->fontMetrics().elidedText(index.data().toString(),Qt::ElideRight,width));
        font.setPixelSize(11);p->setFont(font);p->setPen(selected?Qt::white:QColor(qApp->property("iconColor").toString()));
        auto detail=hash+"   "+index.data(Qt::UserRole+6).toString();
        p->drawText(QRect(x,rect.top()+24,width,18),Qt::AlignVCenter,p->fontMetrics().elidedText(detail,Qt::ElideRight,width));
        p->restore();
    }
};
QIcon Window::glyph(QString key,QString color)const{
    static const QMap<QString,QString> paths={
        {"file","M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h6"},
        {"files","M8 3h8l4 4v11H8z M15 3v5h5 M4 7v14h11"},
        {"search","M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0 M15 15l6 6"},
        {"git","M9 5a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M9 19a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M21 8a3 3 0 1 1-6 0a3 3 0 1 1 6 0 M6 8v8 M18 11c0 6-12 1-12 6"},
        {"debug","M4 4l10 7-10 7z M14 16h6v3a3 3 0 0 1-6 0z M15 16v-1a2 2 0 0 1 4 0v1 M12 18h2m6 0h2"},
        {"symbol","M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10"},
        {"globe","M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0 M3 12h18 M12 3q-8 9 0 18q8-9 0-18"},
        {"settings","M3 6h5m4 0h9 M3 12h10m4 0h4 M3 18h3m4 0h11 M8 4h4v4H8z M13 10h4v4h-4z M6 16h4v4H6z"},
        {"split","M3 4h18v16H3z M12 4v16"},
        {"code","M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 3l-4 18"},
        {"folder","M2 5h8l2 3h10v12H2z"},
        {"plus","M4 12h16 M12 4v16"},
        {"save","M4 3h13l3 3v15H4z M8 3v6h8V3 M8 21v-8h8v8"},
        {"terminal","M3 5l7 7-7 7 M12 19h9"},
        {"ai","M11 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z M19 2v5 M16.5 4.5h5"},
        {"project","M3 4h18v16H3z M3 9h18 M9 9v11"}
    };
    if(color.isEmpty())color=qApp->property("iconColor").toString();
    auto xml=QString("<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48' viewBox='0 0 24 24'><path fill='none' stroke='%1' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round' d='%2'/></svg>").arg(color,paths.value(key));
    QPixmap pix;pix.loadFromData(xml.toUtf8(),"SVG");return QIcon(pix);
}
void Window::updateMirror(){
    if(!mirror||!editor())return;
    auto source=pinned?pinned.data():editor();
    mirror->setDocument(source->document());mirror->setFont(source->font());mirror->setTabStopDistance(source->tabStopDistance());
    mirror->setToolTip(source->file);
}
void Window::splitEditor(){
    pinned.clear();
    if(mirror){mirror->setVisible(mirror->isHidden());updateMirror();return;}
    mirror=new QPlainTextEdit;mirror->setLineWrapMode(QPlainTextEdit::NoWrap);
    split->addWidget(mirror);updateMirror();split->setSizes({500,500});
}
void Window::setWorkspace(QString path){
    if(path.isEmpty())return;
    workspace=path;project={};refresh();side->setCurrentWidget(tree);side->show();
}
void Window::setupFileTree(){
    tree->setContextMenuPolicy(Qt::CustomContextMenu);
    connect(tree,&QTreeWidget::customContextMenuRequested,this,[this](QPoint pos){
        auto item=tree->itemAt(pos);auto path=item?item->data(0,Qt::UserRole).toString():QString();
        auto dir=path.isEmpty()?folder():QFileInfo(path).isDir()?path:QFileInfo(path).absolutePath();
        QMenu menu;
        auto add=menu.addAction(glyph("plus"),trUI("新建文件","New file"));
        auto sub=menu.addAction(glyph("folder"),trUI("新建文件夹","New folder"));
        auto openDir=menu.addAction(trUI("在文件管理器中显示","Reveal folder"));
        auto copy=menu.addAction(trUI("复制路径","Copy path"));
        auto rename=menu.addAction(trUI("重命名文件","Rename file"));
        rename->setEnabled(QFileInfo(path).isFile());
        auto move=menu.addAction(trUI("移到回收站","Move to trash"));move->setEnabled(QFileInfo(path).isFile()&&project.file.isEmpty());
        menu.addSeparator();
        auto include=menu.addAction(trUI("添加到项目","Add to project"));include->setEnabled(!project.file.isEmpty());
        auto exclude=menu.addAction(trUI("从项目移除","Remove from project"));exclude->setEnabled(project.units.contains(path));
        auto options=menu.addAction(trUI("项目设置","Project settings"));options->setEnabled(!project.file.isEmpty());
        auto a=menu.exec(tree->viewport()->mapToGlobal(pos));if(!a)return;
        if(a==options)return projectOptions();
        if(a==openDir){QDesktopServices::openUrl(QUrl::fromLocalFile(dir));return;}
        if(a==copy){QApplication::clipboard()->setText(path.isEmpty()?dir:path);return;}
        auto p=project;
        if(a==include){
            auto files=QFileDialog::getOpenFileNames(this,"Add",dir);if(files.isEmpty())return;
            for(auto f:files)p.insertUnit(f);
        }else if(a==exclude)p.removeUnit(p.units.indexOf(path));
        else if(a==move){
            for(int i=0;i<tabs->count();i++)if(editor(i)->file==path)return warn("请先关闭文件");
            if(QMessageBox::question(this,"Super Dev","移到回收站？\n"+path)!=QMessageBox::Yes)return;
            if(!QFile::moveToTrash(path))return warn("移到回收站失败");
        }else{
            auto name=QInputDialog::getText(this,a->text(),dir,QLineEdit::Normal,a==rename?QFileInfo(path).fileName():"");
            if(name.isEmpty()||name=="."||name==".."||QFileInfo(name).fileName()!=name)return;
            auto dest=QDir(dir).absoluteFilePath(name);
            if(a==sub){if(!QDir(dir).mkdir(name))warn("无法创建目录");refresh();return;}
            if(a==add){
                QFile file(dest);if(!file.open(QFile::WriteOnly|QFile::NewOnly))return warn(file.errorString());
                file.close();if(!p.file.isEmpty())p.insertUnit(dest);open(dest);
            }else if(a==rename){
                if(!QFile::rename(path,dest))return warn("重命名失败");
                for(int i=0;i<tabs->count();i++)if(editor(i)->file==path){editor(i)->file=dest;tabs->setTabText(i,name);tabs->setTabToolTip(i,dest);}
                int idx=p.units.indexOf(path);
                if(idx>=0){p.units[idx]=dest;p.data[QString("unit%1/filename").arg(idx+1)]=QDir(p.root).relativeFilePath(dest);}
            }
        }
        if(!p.file.isEmpty()){auto err=p.save();if(!err.isEmpty())return warn(err);project=p;}
        refresh();
    });
    connect(tree,&QTreeWidget::itemExpanded,this,[this](QTreeWidgetItem *node){
        if(!node->data(0,Qt::UserRole+3).toBool())return;
        node->setData(0,Qt::UserRole+3,false);
        QDir dir(node->data(0,Qt::UserRole).toString());
        for(auto f:dir.entryInfoList(QDir::Dirs|QDir::Files|QDir::NoDotAndDotDot,QDir::DirsFirst|QDir::Name)){
            auto item=new QTreeWidgetItem(node,QStringList{f.fileName()});
            item->setData(0,Qt::UserRole,f.absoluteFilePath());item->setIcon(0,glyph(f.isDir()?"folder":"file"));
            if(f.isDir()){item->setData(0,Qt::UserRole+3,true);item->setChildIndicatorPolicy(QTreeWidgetItem::ShowIndicator);}
        }
    });
}
void Window::gitTree(){
    history->clear();
    auto dir=folder();
    for(auto command:QStringList{"status --short","branch --list","log --all --graph --date=short --format=%h%x09%ad%x09%an%x09%s -80"}){
        auto group=new QTreeWidgetItem(history,QStringList{command.startsWith("log")?trUI("提交图","Commit graph"):command.startsWith("branch")?trUI("分支","Branches"):trUI("更改","Changes")});
        group->setExpanded(true);
        auto p=new QProcess(history);p->setWorkingDirectory(dir);
        auto env=QProcessEnvironment::systemEnvironment();env.remove("SUPERDEV_AI_KEY");p->setProcessEnvironment(env);
        QPersistentModelIndex index(history->indexFromItem(group));
        connect(p,&QProcess::finished,this,[this,p,index,dir](int){
            p->deleteLater();if(!index.isValid())return;
            auto parent=history->itemFromIndex(index);
            QString data=QString::fromUtf8(p->readAllStandardOutput()+p->readAllStandardError());
            for(auto row:data.split('\n',Qt::SkipEmptyParts)){
                auto item=new QTreeWidgetItem(parent,QStringList{row});
                item->setToolTip(0,row);
                if(p->arguments().contains("status"))item->setData(0,Qt::UserRole,QDir(dir).absoluteFilePath(row.mid(3).trimmed()));
                if(p->arguments().contains("log")&&row.contains('\t')){
                    auto first=row.section('\t',0,0);
                    auto hash=QRegularExpression("[a-f0-9]{7,40}$").match(first).captured();
                    item->setData(0,Qt::UserRole+4,hash);
                    item->setData(0,Qt::UserRole+5,first.left(first.size()-hash.size()));
                    item->setData(0,Qt::UserRole+6,row.section('\t',1,1)+"   "+row.section('\t',2,2));
                    item->setText(0,row.section('\t',3));
                }
            }
            history->viewport()->update();
        });
        connect(p,&QProcess::errorOccurred,this,[this,p,index](auto){if(index.isValid())new QTreeWidgetItem(history->itemFromIndex(index),QStringList{p->errorString()});p->deleteLater();});
        p->start("git",QStringList{"-c","core.quotepath=false","-c","status.relativePaths=true","--no-pager"}+command.split(' '));
    }
}
void Window::setupWorkspace(QMenu* view,QMenu* run){
    auto nav=new QToolBar;addToolBar(Qt::LeftToolBarArea,nav);nav->setMovable(false);nav->setObjectName("activityBar");nav->setIconSize({23,23});
    auto links=new QActionGroup(this);
    auto button=[&](QString icon,QString label,std::function<void()> fn,bool check=false){
        auto a=nav->addAction(glyph(icon),label);a->setObjectName("icon-"+icon);
        if(check){a->setCheckable(true);links->addAction(a);}
        connect(a,&QAction::triggered,this,fn);
        return a;
    };
    auto search=new QWidget;auto searchLayout=new QVBoxLayout(search);
    auto hits=new QTreeWidget;hits->setHeaderHidden(true);
    projectSearch->setPlaceholderText(trUI("搜索项目，回车查找","Search project ↵"));
    searchLayout->addWidget(projectSearch);searchLayout->addWidget(hits);
    connect(projectSearch,&QLineEdit::returnPressed,this,[this,hits]{
        hits->clear();auto key=projectSearch->text();if(key.isEmpty())return;
        auto files=projectSources();
        if(!workspace.isEmpty()){
            QDirIterator it(workspace,{"*.cpp","*.h","*.c","*.hpp","*.cc","*.rc"},QDir::Files,QDirIterator::Subdirectories);
            while(it.hasNext()&&files.size()<2000)files<<it.next();
        }
        files.removeDuplicates();
        for(auto path:files){
            if(QFileInfo(path).size()>2000000)continue;
            auto text=textFile(path);for(int i=0;i<tabs->count();++i)if(editor(i)->file==path)text=editor(i)->toPlainText();
            int line=0;
            for(auto row:text.split('\n')){
                ++line;if(!row.contains(key,Qt::CaseInsensitive))continue;
                auto item=new QTreeWidgetItem(hits,QStringList{QFileInfo(path).fileName()+":"+QString::number(line)+"  "+row.trimmed()});
                item->setData(0,Qt::UserRole,path);item->setData(0,Qt::UserRole+1,line);
                if(hits->topLevelItemCount()>1000)return;
            }
        }
    });
    outline->setHeaderHidden(true);history->setHeaderHidden(true);history->header()->setStretchLastSection(true);history->setIndentation(12);history->setItemDelegate(new HistoryDelegate(history));
    history->setMouseTracking(true);
    debugTree->setHeaderLabels({trUI("调试","Debug"),trUI("值 / 行号","Value / Line")});
    auto panel=[&](QWidget *page,QString key,QString title){
        side->addWidget(page);
        return button(key,title,[this,page]{
            side->show();side->setCurrentWidget(page);
            if(page==history)gitTree();
            if(page==outline)symbols();
            if(page==tree)refresh();
            if(projectSearch->isVisible())projectSearch->setFocus();
        },true);
    };
    panel(tree,"files",trUI("资源管理器","Explorer"))->setChecked(true);
    auto searchAction=panel(search,"search",trUI("搜索","Search"));searchAction->setShortcut(QKeySequence("Ctrl+Shift+F"));
    auto gitPage=new QWidget;gitPage->setMinimumWidth(250);
    auto gitLayout=new QVBoxLayout(gitPage);gitLayout->setContentsMargins(6,8,6,0);
    auto message=new QLineEdit;message->setPlaceholderText(trUI("提交说明","Commit message"));
    auto actions=new QHBoxLayout;auto commit=new QPushButton(trUI("提交暂存区","Commit staged"));auto refreshGraph=new QPushButton(trUI("刷新","Refresh"));
    actions->addWidget(commit);actions->addWidget(refreshGraph);
    gitLayout->addWidget(message);gitLayout->addLayout(actions);gitLayout->addWidget(history);
    auto gitAction=panel(gitPage,"git","Git");
    connect(gitAction,&QAction::triggered,this,&Window::gitTree);
    connect(refreshGraph,&QPushButton::clicked,this,&Window::gitTree);
    connect(commit,&QPushButton::clicked,this,[this,message]{
        if(message->text().trimmed().isEmpty()||job.state()!=QProcess::NotRunning)return;
        start(folder(),{{"git",{"commit","-m",message->text()}}});
        connect(&job,&QProcess::finished,this,[this,message](int code){if(!code)message->clear();gitTree();},Qt::SingleShotConnection);
    });
    history->setContextMenuPolicy(Qt::CustomContextMenu);
    connect(history,&QTreeWidget::customContextMenuRequested,this,[this](QPoint pos){
        auto item=history->itemAt(pos);if(!item||job.state()!=QProcess::NotRunning)return;
        auto path=item->data(0,Qt::UserRole).toString(),hash=item->data(0,Qt::UserRole+4).toString();
        if(!hash.isEmpty()){QApplication::clipboard()->setText(hash);statusBar()->showMessage("Copied "+hash,2000);return;}
        if(path.isEmpty())return;
        QMenu menu;
        auto stage=menu.addAction(trUI("暂存","Stage"));
        auto unstage=menu.addAction(trUI("取消暂存","Unstage"));
        auto diff=menu.addAction(trUI("查看修改","Diff"));
        auto staged=menu.addAction(trUI("查看已暂存修改","Staged diff"));
        auto result=menu.exec(history->viewport()->mapToGlobal(pos));if(!result)return;
        QStringList args{"--no-pager"};
        if(result==stage)args<<"add";else if(result==unstage)args<<"restore"<<"--staged";
        else if(result==diff||result==staged){args<<"diff";if(result==staged)args<<"--cached";}
        args<<"--"<<path;
        start(folder(),{{"git",args}});
        connect(&job,&QProcess::finished,this,&Window::gitTree,Qt::SingleShotConnection);
    });
    panel(debugTree,"debug",trUI("调试","Debug"));panel(outline,"symbol",trUI("大纲","Outline"));
    button("globe",trUI("洛谷","Luogu"),[this]{problem();});
    button("ai",trUI("AI 助手","AI Assistant"),[this]{agent();});
    auto space=new QWidget;space->setSizePolicy(QSizePolicy::Preferred,QSizePolicy::Expanding);nav->addWidget(space);
    button("terminal",trUI("终端","Terminal"),[this]{shell();});
    button("settings",trUI("设置","Settings"),[this]{settingsPage();});
    for(auto page:{outline,hits,debugTree,problems,history}){
        connect(page,&QTreeWidget::itemActivated,this,[this](QTreeWidgetItem *item){
            auto path=item->data(0,Qt::UserRole).toString(),hash=item->data(0,Qt::UserRole+4).toString();
            int line=item->data(0,Qt::UserRole+1).toInt(),col=item->data(0,Qt::UserRole+2).toInt();
            if(!hash.isEmpty())return start(folder(),{{"git",{"--no-pager","show",hash}}});
            if(QFileInfo(path).isFile())open(path);
            if(line)editor()->jump(line,qMax(col,1));
        });
    }
    connect(&parseTimer,&QTimer::timeout,this,&Window::symbols);parseTimer.setSingleShot(true);
    setupFileTree();
    auto projectMenu=menuBar()->addMenu(trUI("项目(&P)","Project"));
    action(projectMenu,trUI("打开文件夹…","Open folder…"),"Ctrl+K, Ctrl+O",[this]{setWorkspace(QFileDialog::getExistingDirectory(this,"Folder",folder()));});
    action(projectMenu,trUI("项目设置…","Project settings…"),"Alt+P",[this]{projectOptions();});
    action(projectMenu,trUI("所有设置…","Settings…"),"Ctrl+,",[this]{settingsPage();});
    action(projectMenu,trUI("配置工具链…","Toolchains…"),{},[this]{showFirstRun();});
    action(view,trUI("分栏编辑","Split editor"),"Ctrl+\\",[this]{splitEditor();});
    action(view,trUI("到定义","Go to definition"),"F12",[this]{navigate(editor(),false);});
    action(view,trUI("到实现","Go to implementation"),"Ctrl+F12",[this]{navigate(editor(),true);});
    action(run,trUI("切换断点","Toggle breakpoint"),"Ctrl+F8",[this]{toggleBreakpoint(editor(),editor()->textCursor().blockNumber()+1);});
    for(auto s:QStringList{"继续|Continue|F6|continue","单步跳过|Step over|F8|next","单步进入|Step into|F7|step","跳出|Step out|Shift+F8|finish","调用栈|Backtrace|Alt+F8|bt"}){
        auto a=s.split('|');action(run,a[english?1:0],a[2],[this,a]{debugStep(a[3]);});
    }
    action(run,trUI("监视表达式","Watch expression"),"Ctrl+F7",[this]{
        auto expr=QInputDialog::getText(this,"GDB","Expression");if(expr.isEmpty())return;
        watches<<expr;debugStep("display "+expr);
    });
    connect(&autoSave,&QTimer::timeout,this,[this]{
        for(int i=0;i<tabs->count();++i)if(!editor(i)->file.isEmpty()&&editor(i)->document()->isModified())save(editor(i));
    });
}
