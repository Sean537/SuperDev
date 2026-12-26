#include "window.h"
#include <QtNetwork>
#ifdef SUPERDEV_EDGE
#include <WebView2.h>
template<class Interface,class Result>
class WebCallback final : public Interface {
    std::atomic<ULONG> refs{1};
    std::function<void(Result*)> done;
    IID iid;
public:
    WebCallback(IID id,std::function<void(Result*)> fn):done(fn),iid(id){}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void** ptr) override{
        if(!ptr)return E_POINTER;
        *ptr=nullptr;
        if(id!=IID_IUnknown&&id!=iid)return E_NOINTERFACE;
        *ptr=this;AddRef();return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override{return ++refs;}
    ULONG STDMETHODCALLTYPE Release() override{auto n=--refs;if(!n)delete this;return n;}
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result,Result* value) override{
        done(SUCCEEDED(result)?value:nullptr);return S_OK;
    }
};
class Browser : public QWidget {
    ICoreWebView2Controller* control=nullptr;
    ICoreWebView2* view=nullptr;
    QString pending;
    QLabel *state;
    void fit(){
        if(!control)return;
        RECT bounds{};GetClientRect(reinterpret_cast<HWND>(winId()),&bounds);control->put_Bounds(bounds);
    }
    void resizeEvent(QResizeEvent*) override{fit();}
    void showEvent(QShowEvent*) override{if(control)control->put_IsVisible(TRUE);fit();}
    void hideEvent(QHideEvent*) override{if(control)control->put_IsVisible(FALSE);}
public:
    Browser(){
        setAttribute(Qt::WA_NativeWindow);
        auto layout=new QVBoxLayout(this);
        state=new QLabel("Microsoft Edge WebView2 …");state->setWordWrap(true);layout->addWidget(state);
        using Create=decltype(&CreateCoreWebView2EnvironmentWithOptions);
        static QLibrary loader(QCoreApplication::applicationDirPath()+"/WebView2Loader.dll");
        auto create=reinterpret_cast<Create>(loader.resolve("CreateCoreWebView2EnvironmentWithOptions"));
        if(!create){state->setText(loader.errorString());return;}
        QPointer<Browser> self(this);
        auto handler=new WebCallback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,ICoreWebView2Environment>(
            IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,[self](auto env){
                if(!self)return;
                if(!env){self->state->setText("需要 Microsoft Edge WebView2 Runtime");return;}
                auto child=new WebCallback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,ICoreWebView2Controller>(
                    IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,[self](auto ctrl){
                        if(!self||!ctrl)return;
                        self->control=ctrl;ctrl->AddRef();
                        ctrl->get_CoreWebView2(&self->view);self->state->hide();self->fit();
                        ctrl->put_IsVisible(self->isVisible());
                        self->go(self->pending);
                    });
                env->CreateCoreWebView2Controller(reinterpret_cast<HWND>(self->winId()),child);
                child->Release();
            });
        auto profile=QDir::toNativeSeparators(QCoreApplication::applicationDirPath()+"/config/webview").toStdWString();
        auto hr=create(nullptr,profile.c_str(),nullptr,handler);handler->Release();
        if(FAILED(hr))state->setText("WebView2 初始化失败 "+QString::number(uint(hr),16));
    }
    ~Browser(){if(view)view->Release();if(control){control->Close();control->Release();}}
    void go(QString url){pending=url;if(view&&!pending.isEmpty())view->Navigate(pending.toStdWString().c_str());}
};
#elif defined(HAVE_WEBVIEW)
#include <QtWebView/QWebView>
class Browser : public QWidget {
    QWebView *view=new QWebView;
public:
    Browser(){auto box=new QVBoxLayout(this);box->addWidget(QWidget::createWindowContainer(view));}
    void go(QString url){view->setUrl(QUrl(url));}
};
#else
class Browser : public QLabel {
public:
    void go(QString){setText("此平台需要启用 QtWebView 后端才能访问社区及提交页面。");}
};
#endif
void Window::problem(){
    if(browserPanel){browserPanel->show();browserPanel->raise();return;}
    auto dock=new QDockWidget(trUI("洛谷","Luogu"),this);browserPanel=dock;
    dock->setAllowedAreas(Qt::RightDockWidgetArea|Qt::LeftDockWidgetArea);
    auto body=new QWidget;auto layout=new QVBoxLayout(body);layout->setContentsMargins(4,4,4,4);
    auto row=new QHBoxLayout;
    auto id=new QLineEdit("P1001");id->setMaximumWidth(120);row->addWidget(id);
    auto get=new QPushButton(trUI("获取题面","Fetch"));auto site=new QPushButton(trUI("原题","Online"));
    auto submit=new QPushButton(trUI("复制并提交…","Copy & submit…"));
    auto community=new QPushButton(trUI("社区","Discuss"));row->addWidget(get);row->addWidget(site);row->addWidget(submit);row->addWidget(community);
    layout->addLayout(row);auto pages=new QStackedWidget;layout->addWidget(pages);
    auto content=new QTextBrowser;content->setOpenLinks(false);
    content->setPlainText(trUI("输入题号并获取题面。样例将同步到下方的样例测试。","Enter a problem ID. Fetch also imports samples."));
    pages->addWidget(content);auto browser=new Browser;pages->addWidget(browser);
    auto net=new QNetworkAccessManager(body);
    auto link=[id]{
        auto pid=id->text().trimmed().toUpper();
        return QRegularExpression("^[A-Z0-9_]+$").match(pid).hasMatch()?"https://www.luogu.com.cn/problem/"+pid:QString();
    };
    auto go=[=](QString url){if(url.isEmpty())return;pages->setCurrentWidget(browser);browser->go(url);};
    connect(site,&QPushButton::clicked,body,[=]{go(link());});
    connect(community,&QPushButton::clicked,body,[=]{go("https://www.luogu.com.cn/discuss");});
    connect(submit,&QPushButton::clicked,body,[=,this]{
        if(link().isEmpty())return;
        QApplication::clipboard()->setText(editor()->toPlainText());
        go(link()+"#submit");statusBar()->showMessage("已复制当前代码。请在右侧官网选择语言、粘贴并确认提交。",10000);
    });
    connect(id,&QLineEdit::returnPressed,get,&QPushButton::click);
    connect(get,&QPushButton::clicked,body,[=,this]{
        if(link().isEmpty())return;
        pages->setCurrentWidget(content);content->setPlainText("Loading…");get->setDisabled(true);
        QNetworkRequest req{QUrl(link())};req.setTransferTimeout(30000);
        req.setHeader(QNetworkRequest::UserAgentHeader,"SuperDev/0.2 (Qt; Luogu problem reader)");
        auto reply=net->get(req);
        connect(reply,&QNetworkReply::finished,body,[=,this]{
            reply->deleteLater();get->setEnabled(true);
            if(reply->error()!=QNetworkReply::NoError){content->setPlainText(reply->errorString()+"\n请点击原题查看官网。");return;}
            auto html=reply->readAll();
            auto marker=html.indexOf("id=\"lentille-context\"");
            auto start=html.indexOf('>',marker)+1;auto end=html.indexOf("</script>",start);
            auto p=QJsonDocument::fromJson(html.mid(start,end-start)).object()["data"].toObject()["problem"].toObject();
            if(marker<0||p.isEmpty()){content->setPlainText("无法读取公开题面，请点击原题。");return;}
            auto c=p["content"].toObject();
            QString text="# "+p["pid"].toString()+"  "+p["name"].toString()+"\n\n";
            for(auto section:QStringList{"background|背景","description|题目描述","formatI|输入格式","formatO|输出格式","hint|说明"}){
                auto value=c[section.section('|',0,0)].toString();
                if(!value.isEmpty())text+="## "+section.section('|',1)+"\n\n"+value+"\n\n";
            }
            content->document()->setMarkdown(text,QTextDocument::MarkdownNoHTML);
            auto samples=p["samples"].toArray();
            if(!samples.isEmpty()){loadSamples(samples);bottom->show();bottom->setCurrentIndex(1);}
        });
    });
    dock->setWidget(body);addDockWidget(Qt::RightDockWidgetArea,dock);resizeDocks({dock},{520},Qt::Horizontal);id->selectAll();id->setFocus();
}
