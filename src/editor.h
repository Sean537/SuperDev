#pragma once
#include <QtWidgets>
class Editor : public QPlainTextEdit {
    QWidget *gutter;
    QCompleter *completion;
    void layoutMargin();
    bool eventFilter(QObject*,QEvent*) override;
    void resizeEvent(QResizeEvent*) override;
    void keyPressEvent(QKeyEvent*) override;
public:
    QString file;
    bool bom=false,crlf=false;
    explicit Editor();
    void jump(int line,int column=1);
};
