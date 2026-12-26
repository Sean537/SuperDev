#pragma once
#include "editor.h"
#include "build.h"

class Window : public QMainWindow {
    QString home=QCoreApplication::applicationDirPath(),config=home+"/config/";
    QSettings settings{config+"settings.ini",QSettings::IniFormat};
    QTabWidget *tabs=new QTabWidget,*bottom=new QTabWidget;
    QTreeWidget *tree=new QTreeWidget;
    QComboBox *compiler=new QComboBox,*standard=new QComboBox;
    QPlainTextEdit *log=new QPlainTextEdit;
    QLineEdit *input=new QLineEdit;
    QLabel *position=new QLabel;
    QProcess job;
    QQueue<Step> queue;
    Project project;
    QString sourceTemplate;
    QAction *external;
    int serial=0;
    Editor *editor(int i=-1) const{return static_cast<Editor*>(i<0?tabs->currentWidget():tabs->widget(i));}
    void add(QString file={},QString text={});
    void refresh();
    bool save(Editor*,bool as=false);
    bool discard(Editor*);
    bool saveAll();
    void closeEvent(QCloseEvent*) override;
    void closeTab(int);
    void newProject();
    void build(int mode);
    void start(QString dir,QList<Step> steps);
    void next();
    void print(QString message);
    void shell();
    void tools();
    void agent();
    void theme(QString path);
    void problem();
    void samples();
    QPlainTextEdit *sampleInput=new QPlainTextEdit,*expected=new QPlainTextEdit;
    QComboBox *cases=new QComboBox;
    QTimer limit;
    bool judging=false;
    QByteArray actual;
    QString answer;
    QAction *action(QMenu *menu,QString title,QString key,std::function<void()> fn){
        auto a=menu->addAction(title);
        if(!key.isEmpty()) a->setShortcut(QKeySequence(key));
        connect(a,&QAction::triggered,this,fn);
        return a;
    }
    void warn(QString s){QMessageBox::warning(this,"Super Dev",s);}
    QString folder() const{
        if(!project.file.isEmpty()) return project.root;
        return editor()&&!editor()->file.isEmpty()?QFileInfo(editor()->file).absolutePath():QDir::homePath();
    }
    QString textFile(QString path){
        QFile f(path);
        return f.open(QFile::ReadOnly)?QString::fromUtf8(f.readAll()):QString();
    }
public:
    Window();
    void open(QString file);
    void smoke();
};
