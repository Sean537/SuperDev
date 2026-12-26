#include "window.h"
void Window::extras(QMenu *file,QMenu *edit,QMenu *view){
    setAcceptDrops(true);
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
