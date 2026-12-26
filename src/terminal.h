#pragma once
#include <QtWidgets>

// The editable tail is kept separate from process output, even during async writes.
class Terminal : public QPlainTextEdit {
    QString pending;
    QStringList history;
    int offset=0,index=0;
    void redraw(){
        auto c=textCursor();c.movePosition(QTextCursor::End);
        c.movePosition(QTextCursor::Left,QTextCursor::KeepAnchor,property("tail").toInt());
        c.insertText(pending);
        setProperty("tail",pending.size());
        c.movePosition(QTextCursor::Left,QTextCursor::MoveAnchor,pending.size()-offset);
        setTextCursor(c);ensureCursorVisible();
    }
    void insert(QString s){
        for(auto ch:s){
            if(ch=='\r')continue;
            if(ch=='\n'){
                offset=pending.size();redraw();
                if(!pending.isEmpty())history<<pending;
                index=history.size();
                auto data=pending.toUtf8()+"\n";
                pending.clear();offset=0;setProperty("tail",0);appendOutput("\n");
                process->write(data);
            }else pending.insert(offset++,ch);
        }
        redraw();
    }
public:
    QProcess *process;
    explicit Terminal(QProcess *p):process(p){
        setReadOnly(true);setUndoRedoEnabled(false);setMaximumBlockCount(20000);
        setTextInteractionFlags(Qt::TextSelectableByKeyboard|Qt::TextSelectableByMouse);
        setFont(QFontDatabase::systemFont(QFontDatabase::FixedFont));
        setAttribute(Qt::WA_InputMethodEnabled);
    }
    void clearConsole(){pending.clear();offset=0;setProperty("tail",0);clear();}
    void appendOutput(QString message){
        auto c=textCursor();c.movePosition(QTextCursor::End);
        c.movePosition(QTextCursor::Left,QTextCursor::KeepAnchor,property("tail").toInt());
        message.remove(QRegularExpression("\\x1b\\[[0-9;?]*[a-zA-Z]"));
        c.insertText(message.replace("\r\n","\n"));
        setProperty("tail",0);redraw();
    }
    void inputMethodEvent(QInputMethodEvent *ev) override{
        if(process->state()==QProcess::Running)insert(ev->commitString());
        ev->accept();
    }
    void keyPressEvent(QKeyEvent *e) override{
        if(e->matches(QKeySequence::Copy)&&textCursor().hasSelection()){copy();return;}
        if(process->state()!=QProcess::Running)return QPlainTextEdit::keyPressEvent(e);
        if(e->matches(QKeySequence::Paste)){insert(QApplication::clipboard()->text());return;}
        if(e->matches(QKeySequence::Copy)){process->kill();return;}
        switch(e->key()){
        case Qt::Key_Home: offset=0;break;
        case Qt::Key_End:offset=pending.size();break;
        case Qt::Key_Left: if(offset)--offset;break;
        case Qt::Key_Right: if(offset<pending.size())++offset;break;
        case Qt::Key_Up: case Qt::Key_Down:
            index=qBound(0,index+(e->key()==Qt::Key_Up?-1:1),int(history.size()));
            pending=history.value(index);offset=pending.size();break;
        case Qt::Key_Backspace:if(offset)pending.remove(--offset,1);break;
        case Qt::Key_Delete:pending.remove(offset,1);break;
        case Qt::Key_Return:case Qt::Key_Enter:insert("\n");return;
        default:if(!e->text().isEmpty()&&e->text()[0].isPrint())insert(e->text());return;
        }
        redraw();
    }
};
