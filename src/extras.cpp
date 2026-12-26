#include "window.h"
#include <QtPrintSupport/QPrinter>
#include <QtPrintSupport/QPrintDialog>
void Window::extras(QMenu *file,QMenu *edit,QMenu *view){
    setAcceptDrops(true);
    action(file,trUI("打印…","Print…"),"Ctrl+P",[this]{
        QPrinter printer(QPrinter::HighResolution);QPrintDialog dlg(&printer,this);
        if(dlg.exec())editor()->print(&printer);
    });
    action(file,trUI("导出 HTML…","Export HTML…"),{},[this]{
        auto path=QFileDialog::getSaveFileName(this,"HTML",folder()+"/source.html","HTML (*.html)");
        if(path.isEmpty())return;
        auto doc=editor()->document();
        QTextDocument dest;dest.setDefaultFont(editor()->font());dest.setPlainText(doc->toPlainText());
        QTextCursor c(&dest);
        for(auto b=doc->begin();b.isValid();b=b.next())for(auto format:b.layout()->formats()){
            c.setPosition(b.position()+format.start);c.setPosition(b.position()+format.start+format.length,QTextCursor::KeepAnchor);
            c.mergeCharFormat(format.format);
        }
        auto html=dest.toHtml().replace("<body ","<body bgcolor=\""+editor()->palette().base().color().name()+"\" text=\""+editor()->palette().text().color().name()+"\" ");
        QSaveFile f(path);if(!f.open(QFile::WriteOnly)||f.write(html.toUtf8())<0||!f.commit())warn(f.errorString());
    });
    action(file,trUI("文件属性","File properties"),"Alt+Return",[this]{
        auto e=editor();
        QMessageBox::information(this,trUI("文件属性","File properties"),e->file+
            QString("\nUTF-8  %1  ·  %2 lines  ·  %3 bytes\n%4").arg(e->crlf?"CRLF":"LF").arg(e->blockCount()).arg(e->toPlainText().toUtf8().size()).arg(QFileInfo(e->file).lastModified().toString(Qt::ISODate)));
    });
    action(file,trUI("退出","Exit"),"Ctrl+Q",[this]{close();});
    for(auto name:QStringList{"撤销|Undo","重做|Redo","剪切|Cut","复制|Copy","粘贴|Paste","全选|Select All"}){
        auto slot=name.section('|',1).toLower().remove(' ');if(slot=="selectall")slot="selectAll";
        action(edit,name.section('|',english?1:0,english?1:0),{},[this,slot]{QMetaObject::invokeMethod(editor(),slot.toLatin1().constData());});
    }
    action(view,trUI("源文件 / 头文件切换","Switch header/source"),"Alt+O",[this]{
        QFileInfo current(editor()->file);
        auto options=current.suffix().startsWith('h')?QStringList{"cpp","cc","c","cxx"}:QStringList{"h","hpp","hh"};
        for(auto ext:options){
            auto path=current.absoluteDir().filePath(current.completeBaseName()+"."+ext);
            if(QFileInfo::exists(path))return open(path);
            for(auto f:project.units)if(QFileInfo(f).fileName()==QFileInfo(path).fileName())return open(f);
        }
        statusBar()->showMessage("未找到同名头文件或源文件",3000);
    });
    action(view,trUI("待办事项","TODO list"),"Ctrl+Alt+T",[this]{
        outline->clear();
        for(auto file:projectSources()){
            auto source=textFile(file);
            for(int i=0;i<tabs->count();i++)if(editor(i)->file==file)source=editor(i)->toPlainText();
            int n=0;
            for(auto line:source.split('\n')){
                n++;if(!line.contains(QRegularExpression("\\b(TODO|FIXME|HACK)\\b")))continue;
                auto item=new QTreeWidgetItem(outline,QStringList{QFileInfo(file).fileName()+":"+QString::number(n)+"  "+line.trimmed()});
                item->setData(0,Qt::UserRole,file);item->setData(0,Qt::UserRole+1,n);item->setToolTip(0,line);
            }
        }
        side->setCurrentWidget(outline);side->show();
    });
    action(view,trUI("折叠当前代码块","Fold block"),"Ctrl+Shift+[",[this]{
        auto doc=editor()->document();auto start=editor()->textCursor().block();
        while(start.isValid()&&!start.text().contains('{'))start=start.previous();
        if(!start.isValid())return;
        int depth=0;
        for(auto b=start;b.isValid();b=b.next()){
            auto t=b.text().section("//",0,0);depth+=t.count('{')-t.count('}');
            if(depth<=0){
                for(auto row=start.next();row.isValid()&&row.blockNumber()<b.blockNumber();row=row.next()){
                    row.setVisible(false);row.setLineCount(0);
                }
                doc->markContentsDirty(0,doc->characterCount());editor()->setTextCursor(QTextCursor(start));break;
            }
        }
    });
    action(view,trUI("展开所有代码块","Unfold all"),"Ctrl+Shift+]",[this]{
        auto doc=editor()->document();
        for(auto b=doc->begin();b.isValid();b=b.next()){b.setVisible(true);b.setLineCount(1);}
        doc->markContentsDirty(0,doc->characterCount());
    });
    action(view,trUI("状态栏","Status bar"),{},[this]{statusBar()->setVisible(statusBar()->isHidden());});
    action(view,trUI("切换分栏方向","Rotate split"),{},[this]{
        if(!mirror||mirror->isHidden())splitEditor();
        split->setOrientation(split->orientation()==Qt::Horizontal?Qt::Vertical:Qt::Horizontal);
    });
    auto recent=file->addMenu(trUI("最近打开","Recent files"));
    connect(recent,&QMenu::aboutToShow,this,[this,recent]{
        recent->clear();
        for(auto path:settings.value("recent").toStringList())if(QFileInfo::exists(path))
            recent->addAction(path,this,[this,path]{open(path);});
        recent->addSeparator();recent->addAction(trUI("清空历史","Clear history"),this,[this]{settings.remove("recent");});
    });
    action(file,trUI("关闭全部","Close all"),"Ctrl+Shift+W",[this]{
        for(int i=0;i<tabs->count();i++)if(!discard(editor(i)))return;
        int n=tabs->count();
        while(n--){auto e=editor(0);e->document()->setModified(false);closeTab(0);}
        project={};workspace.clear();refresh();
    });
    edit->addSeparator();
    action(edit,trUI("格式化代码","Reformat code"),"Ctrl+Alt+L",[this]{
        QPointer<Editor> target=editor();auto old=target->toPlainText();
        auto tool=settings.value("format").toString();
        if(tool.isEmpty())tool=QStandardPaths::findExecutable("clang-format",{QFileInfo(Language::detect()).absolutePath()});
        if(tool.isEmpty())tool=QStandardPaths::findExecutable("clang-format");
        if(tool.isEmpty())return warn("请在设置中指定 clang-format");
        QProcess p;p.setWorkingDirectory(folder());
        p.start(tool,{"-style="+settings.value("style","LLVM").toString(),"-assume-filename="+(target->file.isEmpty()?QString("main.cpp"):target->file)});
        p.write(old.toUtf8());p.closeWriteChannel();
        if(!p.waitForFinished(8000)||p.exitCode()!=0||p.exitStatus()!=QProcess::NormalExit)return warn(p.errorString()+"\n"+QString::fromUtf8(p.readAllStandardError()));
        auto formatted=QString::fromUtf8(p.readAllStandardOutput());if(formatted.isEmpty()||old==formatted)return;
        auto c=target->textCursor();c.select(QTextCursor::Document);c.insertText(formatted);
    });
    action(edit,trUI("复制当前行","Duplicate line"),"Ctrl+Shift+D",[this]{
        auto c=editor()->textCursor();c.movePosition(QTextCursor::EndOfBlock);c.insertText("\n"+c.block().text());editor()->setTextCursor(c);
    });
    action(edit,trUI("删除当前行","Delete line"),"Ctrl+Shift+K",[this]{
        auto c=editor()->textCursor();c.select(QTextCursor::LineUnderCursor);c.removeSelectedText();c.deleteChar();
    });
    action(edit,trUI("插入类…","Insert class…"),{},[this]{
        auto name=QInputDialog::getText(this,"C++","Class");
        if(QRegularExpression("^[A-Za-z_]\\w*$").match(name).hasMatch())
            editor()->insertPlainText(QString("class %1 {\npublic:\n    %1() = default;\n    ~%1() = default;\n\nprivate:\n};\n").arg(name));
    });
    action(edit,trUI("插入函数…","Insert function…"),{},[this]{
        auto text=QInputDialog::getText(this,"C++","Signature",QLineEdit::Normal,"void solve()");
        if(!text.isEmpty())editor()->insertPlainText(text+" {\n    \n}\n");
    });
    action(view,trUI("命令面板","Command palette"),"Ctrl+Shift+P",[this]{
        QDialog dialog(this,Qt::Dialog|Qt::FramelessWindowHint);dialog.resize(540,400);
        auto layout=new QVBoxLayout(&dialog);auto search=new QLineEdit;search->setPlaceholderText(trUI("搜索命令…","Search actions…"));
        auto list=new QListWidget;layout->addWidget(search);layout->addWidget(list);
        auto actions=findChildren<QAction*>();
        for(int i=0;i<actions.size();++i){
            auto a=actions[i];if(a->isSeparator()||!a->isEnabled()||a->menu()||a->text().isEmpty()||a->shortcut()==QKeySequence("Ctrl+Shift+P"))continue;
            auto item=new QListWidgetItem(a->text()+"     "+a->shortcut().toString(),list);item->setData(Qt::UserRole,i);
        }
        list->setCurrentRow(0);
        connect(search,&QLineEdit::textChanged,&dialog,[list](QString s){
            list->setCurrentRow(-1);
            for(int i=0;i<list->count();i++){
                auto item=list->item(i);item->setHidden(!item->text().contains(s,Qt::CaseInsensitive));
                if(!item->isHidden()&&!list->currentItem())list->setCurrentRow(i);
            }
        });
        connect(list,&QListWidget::itemActivated,&dialog,&QDialog::accept);
        connect(search,&QLineEdit::returnPressed,&dialog,&QDialog::accept);
        search->setFocus();if(dialog.exec()&&list->currentItem())actions[list->currentItem()->data(Qt::UserRole).toInt()]->trigger();
    });
    auto tabbar=tabs->tabBar();tabbar->setContextMenuPolicy(Qt::CustomContextMenu);
    connect(tabbar,&QTabBar::customContextMenuRequested,this,[this,tabbar](QPoint pos){
        int i=tabbar->tabAt(pos);if(i<0)return;
        tabs->setCurrentIndex(i);
        QMenu m;
        auto right=m.addAction(trUI("在右侧打开","Open to the right"));
        auto other=m.addAction(trUI("关闭其他标签","Close others"));
        auto copy=m.addAction(trUI("复制完整路径","Copy path"));
        auto close=m.addAction(trUI("关闭","Close"));
        auto a=m.exec(tabbar->mapToGlobal(pos));
        if(a==right){if(!mirror||mirror->isHidden())splitEditor();pinned=editor();updateMirror();}
        if(a==copy)QApplication::clipboard()->setText(editor()->file);
        if(a==close)closeTab(i);
        if(a==other)for(int k=tabs->count()-1;k>=0;--k)if(k!=i)closeTab(k);
    });
}
void Window::dragEnterEvent(QDragEnterEvent *e){if(e->mimeData()->hasUrls())e->acceptProposedAction();}
void Window::dropEvent(QDropEvent *e){
    for(auto url:e->mimeData()->urls())if(url.isLocalFile()){
        auto path=url.toLocalFile();
        if(QFileInfo(path).isDir())setWorkspace(path);else open(path);
    }
    e->acceptProposedAction();
}
