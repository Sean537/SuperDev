#pragma once
#include <QtWidgets>
class Editor : public QPlainTextEdit {
    QSyntaxHighlighter *highlight;
    QWidget *gutter;
    int tabWidth=4;
    bool numbers=true,pairing=true,autoIndent=true,suggest=true,hints=true,spaces=true;
    QStringList signatures;
    void wheelEvent(QWheelEvent*) override;
    void contextMenuEvent(QContextMenuEvent*) override;
    void mousePressEvent(QMouseEvent*) override;
    void hint(QString token);
    void markLine();
    QCompleter *completion;
    void layoutMargin();
    bool eventFilter(QObject*,QEvent*) override;
    void resizeEvent(QResizeEvent*) override;
    void keyPressEvent(QKeyEvent*) override;
public:
    QString file;
    bool bom=false,crlf=false;
    explicit Editor();
    QSet<int> points;
    int stopped=0;
    std::function<void(int)> toggle;
    std::function<void(bool)> navigate;
    std::function<void(int)> zoomed;
    std::function<void(QString)> semantic;
    void showCompletion(QJsonValue);
    void showSignature(QJsonValue);
    void configure(QSettings &settings);
    void index(const QStringList& items);
    void repaintMarks(){gutter->update();markLine();}
    void jump(int line,int column=1);
};
