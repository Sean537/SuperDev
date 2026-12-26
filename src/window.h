#pragma once
#include "editor.h"
#include "build.h"
#include "terminal.h"
#include "language.h"

class Window : public QMainWindow {
    QString home=QCoreApplication::applicationDirPath(),config=home+"/config/";
    QSettings settings{config+"settings.ini",QSettings::IniFormat};
    QTabWidget *tabs=new QTabWidget,*bottom=new QTabWidget;
    QTreeWidget *tree=new QTreeWidget;
    QComboBox *compiler=new QComboBox,*standard=new QComboBox;
    QLabel *position=new QLabel;
    QProcess job,shellProcess;
    Terminal *shellView=nullptr;
    Terminal *log=new Terminal(&job);
    QSplitter *split=new QSplitter;
    QStackedWidget *side=new QStackedWidget;
    QTreeWidget *outline=new QTreeWidget,*history=new QTreeWidget,*debugTree=new QTreeWidget;
    QLineEdit *projectSearch=new QLineEdit;
    QPlainTextEdit *mirror=nullptr;
    QPointer<Editor> pinned;
    void extras(QMenu*,QMenu*,QMenu*);
    void dragEnterEvent(QDragEnterEvent*) override;
    void dropEvent(QDropEvent*) override;
    QWidget *browserPanel=nullptr;
    QTimer autoSave;
    bool english=settings.value("lang","简体中文").toString()=="English";
    QString trUI(QString zh,QString en)const{return english?en:zh;}
    QString workspace;
    QString sessionKey;
    Language language;
    void startLanguage();
    void fallbackNavigation(Editor*,bool);
    void setupWorkspace(QMenu *view,QMenu *run);
    void splitEditor();
    void gitTree();
    void debugStep(QString cmd);
    void symbols();
    void navigate(Editor*,bool);
    void projectOptions();
    void applySettings();
    void settingsPage(int index=0);
    void configureCompiler(QString path);
    void loadSamples(QJsonArray data);
    QString defaultText()const;
    void translateUi(QWidget*);
    void updateProblems(QString text);
    void setWorkspace(QString path);
    void setupFileTree();
    void onDebugOutput(QString text);
    QStringList projectSources() const;
    QTreeWidget *problems=new QTreeWidget;
    QTimer parseTimer;
    QIcon glyph(QString key,QString color={}) const;
    void updateMirror();
    QStringList symbolIndex;
    void showFirstRun();
    void configureEditor(Editor*);
    void toggleBreakpoint(Editor*,int);
    QStringList watches;
    QString debugBuffer;
    QHash<QString,QSet<int>> breakpoints;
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
        if(!workspace.isEmpty())return workspace;
        return editor()&&!editor()->file.isEmpty()?QFileInfo(editor()->file).absolutePath():QDir::homePath();
    }
    QString textFile(QString path){
        QFile f(path);
        return f.open(QFile::ReadOnly)?QString::fromUtf8(f.readAll()):QString();
    }
public:
    Window();
    void firstRun(){if(!settings.value("guided").toBool())showFirstRun();}
    void open(QString file);
    void smoke();
};
