#include "editor.h"

static const QStringList words=QString("alignas auto bool break case catch char class concept const constexpr continue default delete do double else enum explicit extern false float for friend if inline int long namespace new noexcept nullptr operator override private protected public register requires return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void while std string vector map pair set queue stack priority_queue array sort max min cout cin endl scanf printf main lower_bound upper_bound push_back emplace_back").split(' ');

class Highlight : public QSyntaxHighlighter {
    QRegularExpression tokens{R"rx((//.*|/\*.*?\*/|/\*.*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\s*include\s*<.*>)|(\b\d[\w.]*\b)|(\b\w+\b))rx"};
public:
    using QSyntaxHighlighter::QSyntaxHighlighter;
    void highlightBlock(const QString& s) override {
        if(!document()->property("syntax").toBool())return;
        auto colors=qApp->property("syntax").toStringList();
        setCurrentBlockState(0);
        int start=0;
        if(previousBlockState()==1){
            start=s.indexOf("*/")+2;
            if(start==1){setCurrentBlockState(1);start=s.size();}
            setFormat(0,start,QColor(colors.value(0,"#829989")));
        }
        auto it=tokens.globalMatch(s,start);
        while(it.hasNext()){
            auto m=it.next();
            auto t=m.captured();
            QColor c;
            if(m.hasCaptured(1)){
                c=QColor(colors.value(0,"#829989"));
                if(t.startsWith("/*")&&!t.endsWith("*/")) setCurrentBlockState(1);
            }else if(m.hasCaptured(2)) c=QColor(colors.value(1,"#efba8b"));
            else if(m.hasCaptured(3)) c=QColor(colors.value(2,"#c8acff"));
            else if(words.contains(t)) c=QColor(colors.value(3,"#83bfff"));
            else if(s.mid(m.capturedEnd(),1)=="(") c=QColor(colors.value(4,"#66ddc1"));
            if(c.isValid()) setFormat(m.capturedStart(),m.capturedLength(),c);
        }
    }
};
Editor::Editor(){
    setLineWrapMode(NoWrap);
    auto face=QFontDatabase::systemFont(QFontDatabase::FixedFont);
    face.setFamilies({"Cascadia Mono","Consolas","Menlo","DejaVu Sans Mono",face.family()});
    face.setPointSize(12);
    setFont(face);
    setTabStopDistance(fontMetrics().horizontalAdvance(' ')*4);
    highlight=new Highlight(document());
    gutter=new QWidget(this);
    gutter->installEventFilter(this);
    connect(this,&Editor::blockCountChanged,this,&Editor::layoutMargin);
    connect(this,&Editor::updateRequest,this,[this]{gutter->update();});
    connect(this,&Editor::cursorPositionChanged,this,&Editor::markLine);
    completion=new QCompleter(words,this);
    completion->setWidget(this);
    connect(completion,qOverload<const QString&>(&QCompleter::activated),this,[this](const QString& word){
        auto c=textCursor();
        c.select(QTextCursor::WordUnderCursor); c.insertText(word);
    });
}
void Editor::layoutMargin(){
    int w=numbers?34+fontMetrics().horizontalAdvance('9')*qMax(2,int(QString::number(blockCount()).size())):18;
    setViewportMargins(w,0,0,0);
    gutter->setGeometry(0,0,w,height());
}
void Editor::resizeEvent(QResizeEvent* e){
    QPlainTextEdit::resizeEvent(e); layoutMargin();
}
bool Editor::eventFilter(QObject* o,QEvent* e){
    if(o==gutter&&e->type()==QEvent::MouseButtonPress){
        auto ev=static_cast<QMouseEvent*>(e);
        if(toggle)toggle(cursorForPosition(QPoint(1,ev->pos().y())).blockNumber()+1);
        return true;
    }
    if(o==gutter&&e->type()==QEvent::Paint){
        QPainter p(gutter);
        p.setPen(QColor("#73859c"));
        for(auto b=firstVisibleBlock();b.isValid();b=b.next()){
            if(!b.isVisible())continue;
            int y=blockBoundingGeometry(b).translated(contentOffset()).top();
            if(y>height()) break;
            if(points.contains(b.blockNumber()+1)){
                p.setRenderHint(QPainter::Antialiasing);
                p.setBrush(QColor("#e5515e"));p.setPen(Qt::NoPen);
                p.drawEllipse(4,y+(fontMetrics().height()-11)/2,11,11);
                p.setPen(QColor("#73859c"));
            }
            if(numbers)p.drawText(0,y,gutter->width()-12,fontMetrics().height(),Qt::AlignRight,QString::number(b.blockNumber()+1));
        }
        return true;
    }
    return QPlainTextEdit::eventFilter(o,e);
}
void Editor::jump(int line,int column){
    auto block=document()->findBlockByNumber(line-1);
    if(!block.isValid()) return;
    QTextCursor c(block);
    c.movePosition(QTextCursor::Right,QTextCursor::MoveAnchor,qBound(0,column-1,block.length()-1));
    setTextCursor(c); centerCursor(); setFocus();
}
void Editor::keyPressEvent(QKeyEvent* e){
    int k=e->key();
    if(completion->popup()->isVisible()&&(k==Qt::Key_Enter||k==Qt::Key_Return||k==Qt::Key_Tab||k==Qt::Key_Escape)){
        e->ignore();return;
    }
    auto c=textCursor();
    if(k==Qt::Key_Insert){setOverwriteMode(!overwriteMode());return;}
    QString indentUnit=spaces?QString(tabWidth,' '):QString("\t");
    if((k==Qt::Key_Tab&&c.hasSelection())||k==Qt::Key_Backtab){
        int first=document()->findBlock(c.selectionStart()).blockNumber();
        int last=document()->findBlock(qMax(c.selectionStart(),c.selectionEnd()-1)).blockNumber();
        c.beginEditBlock();
        for(int i=first;i<=last;++i){
            c.setPosition(document()->findBlockByNumber(i).position());
            if(k==Qt::Key_Tab)c.insertText(indentUnit);
            else if(c.block().text().startsWith('\t'))c.deleteChar();
            else for(int n=0;n<tabWidth&&c.block().text().startsWith(' ');n++)c.deleteChar();
        }
        c.endEditBlock();return;
    }
    if(k==Qt::Key_Return&&autoIndent){
        auto before=c.block().text().left(c.positionInBlock());
        QString indent=QRegularExpression("^\\s*").match(before).captured();
        bool brace=before.trimmed().endsWith('{');
        bool pair=brace&&c.block().text().mid(c.positionInBlock()).startsWith('}');
        c.beginEditBlock();
        c.insertText("\n"+indent+(brace?indentUnit:""));
        if(pair){c.insertText("\n"+indent);c.movePosition(QTextCursor::Up);c.movePosition(QTextCursor::EndOfLine);}
        c.endEditBlock();setTextCursor(c);return;
    }
    if(k==Qt::Key_Tab&&!c.hasSelection()){insertPlainText(indentUnit);return;}
    QString left="([{",right=")]}";
    if(semantic&&hints&&(e->text()=="("||e->text()==","))QTimer::singleShot(0,this,[this]{semantic("signatureHelp");});
    if(e->text()=="("&&hints){
        auto prev=c;prev.movePosition(QTextCursor::PreviousWord);prev.select(QTextCursor::WordUnderCursor);hint(prev.selectedText());
    }
    if(pairing&&k==Qt::Key_Backspace&&!c.hasSelection()){
        int pos=c.positionInBlock();
        if(pos>0&&pos<c.block().length()-1){
            int i=left.indexOf(c.block().text()[pos-1]);
            if(i>=0&&c.block().text()[pos]==right[i]){c.deleteChar();c.deletePreviousChar();return;}
        }
    }
    if(pairing&&e->text().size()==1&&!c.hasSelection()){
        int i=left.indexOf(e->text());
        if(i>=0){c.insertText(e->text()+right[i]);c.movePosition(QTextCursor::Left);setTextCursor(c);return;}
        if(right.contains(e->text())&&c.block().text().mid(c.positionInBlock(),1)==e->text()){
            c.movePosition(QTextCursor::Right);setTextCursor(c);return;
        }
    }
    bool manual=k==Qt::Key_Space&&e->modifiers().testFlag(Qt::ControlModifier);
    if(!manual)QPlainTextEdit::keyPressEvent(e);
    if(!suggest&&!manual)return;
    c=textCursor(); c.select(QTextCursor::WordUnderCursor);
    auto prefix=c.selectedText();
    if(semantic&&(manual||QString(".>:").contains(e->text())||(prefix.size()>=2&&!e->text().isEmpty()&&e->text()[0].isLetter())))semantic("completion");
    if(!manual&&(prefix.size()<2||e->text().isEmpty()||!e->text()[0].isLetter())){completion->popup()->hide();return;}
    if(manual&&prefix.trimmed().isEmpty())prefix.clear();
    completion->setCompletionPrefix(prefix);
    if(completion->completionCount()&&completion->currentCompletion()!=prefix){
        auto r=cursorRect();r.setWidth(220);completion->complete(r);
    }else completion->popup()->hide();
}

void Editor::markLine(){
    QTextEdit::ExtraSelection line;
    line.cursor=textCursor();line.cursor.clearSelection();
    line.format.setBackground(stopped==line.cursor.blockNumber()+1?QColor(238,174,49,75):QColor(100,155,220,26));
    line.format.setProperty(QTextFormat::FullWidthSelection,true);
    setExtraSelections({line});
}
void Editor::configure(QSettings &s){
    auto f=font();
    f.setFamily(s.value("font","Consolas").toString());f.setPointSize(s.value("size",12).toInt());setFont(f);
    tabWidth=s.value("tab",4).toInt();setTabStopDistance(tabWidth*fontMetrics().horizontalAdvance(' '));
    numbers=s.value("numbers",true).toBool();pairing=s.value("pair",true).toBool();
    autoIndent=s.value("indent",true).toBool();suggest=s.value("completion",true).toBool();
    hints=s.value("hints",true).toBool();spaces=s.value("spaces",true).toBool();
    setLineWrapMode(s.value("wrap").toBool()?WidgetWidth:NoWrap);
    auto opt=document()->defaultTextOption();
    opt.setFlags(s.value("whitespace").toBool()?QTextOption::ShowTabsAndSpaces:QTextOption::Flags{});
    document()->setDefaultTextOption(opt);
    document()->setProperty("syntax",s.value("syntax",true).toBool());
    highlight->rehighlight();layoutMargin();markLine();
}
void Editor::index(const QStringList& items){
    signatures=items;
    QStringList list=words;
    for(auto s:items)list<<s.section('\t',0,0);
    auto it=QRegularExpression("\\b[A-Za-z_]\\w{2,}\\b").globalMatch(toPlainText());
    while(it.hasNext())list<<it.next().captured();
    list.removeDuplicates();list.sort();
    if(!completion->popup()->isVisible())if(auto model=qobject_cast<QStringListModel*>(completion->model()))model->setStringList(list);
}
void Editor::hint(QString token){
    QStringList matches;
    for(auto s:signatures)if(s.section('\t',0,0)==token)matches<<s.section('\t',1,1);
    static const QMap<QString,QString> builtin={{"sort","std::sort(RandomIt first, RandomIt last, Compare comp = {})"},{"max","const T& std::max(const T& a, const T& b)"},{"min","const T& std::min(const T& a, const T& b)"},{"printf","int printf(const char* format, ...)"},{"scanf","int scanf(const char* format, ...)"},{"push_back","void push_back(const T& value)"},{"lower_bound","ForwardIt lower_bound(ForwardIt first, ForwardIt last, const T& value)"}};
    if(builtin.contains(token))matches<<builtin[token];
    matches.removeDuplicates();
    if(!matches.isEmpty())QToolTip::showText(viewport()->mapToGlobal(cursorRect().bottomRight()),matches.mid(0,5).join('\n').toHtmlEscaped().replace("\n","<br>"),this);
}
void Editor::wheelEvent(QWheelEvent *e){
    if(!e->modifiers().testFlag(Qt::ControlModifier))return QPlainTextEdit::wheelEvent(e);
    if(e->angleDelta().y()&&zoomed)zoomed(qBound(6,font().pointSize()+(e->angleDelta().y()>0?1:-1),60));
    e->accept();
}
void Editor::contextMenuEvent(QContextMenuEvent* e){
    if(!textCursor().hasSelection())setTextCursor(cursorForPosition(e->pos()));
    QScopedPointer<QMenu> menu(createStandardContextMenu());
    menu->addSeparator();
    auto go=menu->addAction("到定义   F12"),impl=menu->addAction("到实现   Ctrl+F12");
    auto info=menu->addAction("函数签名"),bp=menu->addAction("切换断点   Ctrl+F8");
    auto a=menu->exec(e->globalPos());
    if((a==go||a==impl)&&navigate)navigate(a==impl);
    if(a==bp&&toggle)toggle(textCursor().blockNumber()+1);
    if(a==info){auto c=textCursor();c.select(QTextCursor::WordUnderCursor);hint(c.selectedText());}
}
void Editor::mousePressEvent(QMouseEvent *e){
    QPlainTextEdit::mousePressEvent(e);
    if(e->modifiers().testFlag(Qt::ControlModifier)&&e->button()==Qt::LeftButton&&navigate)navigate(false);
}

void Editor::showCompletion(QJsonValue value){
    if(!hasFocus()&&!completion->popup()->isVisible())return;
    QStringList list;
    auto results=value.isArray()?value.toArray():value.toObject()["items"].toArray();
    for(auto result:results){
        auto entry=result.toObject();
        auto text=entry["filterText"].toString().trimmed();
        if(text.isEmpty())text=entry["label"].toString().trimmed().section('(',0,0);
        if(!text.isEmpty())list<<text;
    }
    if(list.isEmpty())return;
    list.removeDuplicates();
    auto c=textCursor();auto before=c.block().text().left(c.positionInBlock());
    auto prefix=QRegularExpression("[a-zA-Z_0-9]+$").match(before).captured();
    if(auto model=qobject_cast<QStringListModel*>(completion->model()))model->setStringList(list);
    completion->setCompletionPrefix(prefix);
    if(completion->completionCount()&&completion->currentCompletion()!=prefix){
        auto r=cursorRect();r.setWidth(310);completion->complete(r);
    }
}
void Editor::showSignature(QJsonValue value){
    QStringList labels;
    for(auto r:value.toObject()["signatures"].toArray())labels<<r.toObject()["label"].toString();
    if(!labels.isEmpty()&&hasFocus())QToolTip::showText(viewport()->mapToGlobal(cursorRect().bottomRight()),labels.mid(0,6).join('\n').toHtmlEscaped().replace("\n","<br>"),this);
}
