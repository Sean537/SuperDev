#include "editor.h"

static const QStringList words=QString("alignas auto bool break case catch char class concept const constexpr continue default delete do double else enum explicit extern false float for friend if inline int long namespace new noexcept nullptr operator override private protected public register requires return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void while std string vector map pair set queue stack priority_queue array sort max min cout cin endl scanf printf main lower_bound upper_bound push_back emplace_back").split(' ');

class Highlight : public QSyntaxHighlighter {
    QRegularExpression tokens{R"rx((//.*|/\*.*?\*/|/\*.*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^\s*#\s*include\s*<.*>)|(\b\d[\w.]*\b)|(\b\w+\b))rx"};
public:
    using QSyntaxHighlighter::QSyntaxHighlighter;
    void highlightBlock(const QString& s) override {
        setCurrentBlockState(0);
        int start=0;
        if(previousBlockState()==1){
            start=s.indexOf("*/")+2;
            if(start==1){setCurrentBlockState(1);start=s.size();}
            setFormat(0,start,QColor("#829989"));
        }
        auto it=tokens.globalMatch(s,start);
        while(it.hasNext()){
            auto m=it.next();
            auto t=m.captured();
            QColor c;
            if(m.hasCaptured(1)){
                c=QColor("#829989");
                if(t.startsWith("/*")&&!t.endsWith("*/")) setCurrentBlockState(1);
            }else if(m.hasCaptured(2)) c=QColor("#efba8b");
            else if(m.hasCaptured(3)) c=QColor("#c8acff");
            else if(words.contains(t)) c=QColor("#83bfff");
            else if(s.mid(m.capturedEnd(),1)=="(") c=QColor("#66ddc1");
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
    new Highlight(document());
    gutter=new QWidget(this);
    gutter->installEventFilter(this);
    connect(this,&Editor::blockCountChanged,this,&Editor::layoutMargin);
    connect(this,&Editor::updateRequest,this,[this]{gutter->update();});
    auto mark=[this]{
        QTextEdit::ExtraSelection line;
        line.cursor=textCursor(); line.cursor.clearSelection();
        line.format.setBackground(QColor(116,160,210,24));
        line.format.setProperty(QTextFormat::FullWidthSelection,true);
        setExtraSelections({line});
    };
    connect(this,&Editor::cursorPositionChanged,this,mark);
    mark();
    completion=new QCompleter(words,this);
    completion->setWidget(this);
    connect(completion,qOverload<const QString&>(&QCompleter::activated),this,[this](const QString& word){
        auto c=textCursor();
        c.select(QTextCursor::WordUnderCursor); c.insertText(word);
    });
}
void Editor::layoutMargin(){
    int w=24+fontMetrics().horizontalAdvance('9')*qMax(2,int(QString::number(blockCount()).size()));
    setViewportMargins(w,0,0,0);
    gutter->setGeometry(0,0,w,height());
}
void Editor::resizeEvent(QResizeEvent* e){
    QPlainTextEdit::resizeEvent(e); layoutMargin();
}
bool Editor::eventFilter(QObject* o,QEvent* e){
    if(o==gutter&&e->type()==QEvent::Paint){
        QPainter p(gutter);
        p.setPen(QColor("#73859c"));
        for(auto b=firstVisibleBlock();b.isValid();b=b.next()){
            int y=blockBoundingGeometry(b).translated(contentOffset()).top();
            if(y>height()) break;
            p.drawText(0,y,gutter->width()-12,fontMetrics().height(),Qt::AlignRight,QString::number(b.blockNumber()+1));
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
    if(k==Qt::Key_Return){
        auto before=c.block().text().left(c.positionInBlock());
        QString indent=QRegularExpression("^\\s*").match(before).captured();
        bool brace=before.trimmed().endsWith('{');
        bool pair=brace&&c.block().text().mid(c.positionInBlock()).startsWith('}');
        c.beginEditBlock();
        c.insertText("\n"+indent+(brace?"    ":""));
        if(pair){c.insertText("\n"+indent);c.movePosition(QTextCursor::Up);c.movePosition(QTextCursor::EndOfLine);}
        c.endEditBlock();setTextCursor(c);return;
    }
    if(k==Qt::Key_Tab&&!c.hasSelection()){insertPlainText("    ");return;}
    QString left="([{",right=")]}";
    if(e->text().size()==1&&!c.hasSelection()){
        int i=left.indexOf(e->text());
        if(i>=0){c.insertText(e->text()+right[i]);c.movePosition(QTextCursor::Left);setTextCursor(c);return;}
        if(right.contains(e->text())&&c.block().text().mid(c.positionInBlock(),1)==e->text()){
            c.movePosition(QTextCursor::Right);setTextCursor(c);return;
        }
    }
    QPlainTextEdit::keyPressEvent(e);
    c=textCursor(); c.select(QTextCursor::WordUnderCursor);
    auto prefix=c.selectedText();
    if(prefix.size()<2||e->text().isEmpty()||!e->text()[0].isLetter()){completion->popup()->hide();return;}
    completion->setCompletionPrefix(prefix);
    if(completion->completionCount()&&completion->currentCompletion()!=prefix){
        auto r=cursorRect();r.setWidth(220);completion->complete(r);
    }else completion->popup()->hide();
}
