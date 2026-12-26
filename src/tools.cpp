#include "window.h"
#include <QtNetwork>
#ifdef HAVE_WEBVIEW
#include <QtWebView/QWebView>
#include <QtWebView/qtwebview-config.h>
#endif
void Window::theme(QString path){
    auto css=textFile(path=="custom"?config+"themes/custom.qss":path);
    if(css.isEmpty())css=textFile(":/ui/dark.qss");
    qApp->setStyleSheet(css);
}
void Window::tools(){
    auto git=menuBar()->addMenu("Git");
    auto gitRun=[this](QStringList args){
        if(saveAll())start(folder(),{{"git",QStringList{"--no-pager"}+args}});
    };
    action(git,"初始化仓库",{},[=]{gitRun({"init"});});
    action(git,"状态","Ctrl+Shift+G",[=]{gitRun({"status","-sb"});});
    action(git,"查看差异",{},[=]{gitRun({"diff"});});
    action(git,"已暂存差异",{},[=]{gitRun({"diff","--cached"});});
    action(git,"暂存当前文件",{},[this,gitRun]{
        if(save(editor()))gitRun({"add","--",editor()->file});
    });
    action(git,"提交已暂存内容",{},[this,gitRun]{
        auto msg=QInputDialog::getText(this,"Git commit","提交说明");
        if(!msg.trimmed().isEmpty())gitRun({"commit","-m",msg});
    });
    action(git,"提交历史",{},[=]{gitRun({"log","--oneline","-30"});});
    auto menu=menuBar()->addMenu("工具(&T)");
    action(menu,"缺省源…",{},[this]{
        bool ok;
        auto text=QInputDialog::getMultiLineText(this,"缺省源","新建 C++ 文件时插入",sourceTemplate,&ok);
        if(ok){sourceTemplate=text;settings.setValue("template",text);}
    });
    action(menu,"加载 QSS 主题…",{},[this]{
        auto path=QFileDialog::getOpenFileName(this,"主题",config+"themes","QSS (*.qss)");
        if(!path.isEmpty()){
            auto css=textFile(path=="custom"?config+"themes/custom.qss":path);
            QSaveFile f(config+"themes/custom.qss");
            if(css.isEmpty()||!f.open(QFile::WriteOnly)||f.write(css.toUtf8())<0||!f.commit())return warn("无法导入主题");
            settings.setValue("theme","custom");theme(f.fileName());
        }
    });
    action(menu,"恢复默认主题",{},[this]{settings.remove("theme");theme(":/ui/dark.qss");});
    action(menu,"洛谷题目…","Ctrl+L",[this]{problem();});
    action(menu,"AI 修改当前文件…","Ctrl+I",[this]{agent();});
    action(menu,"打开配置目录",{},[this]{QDesktopServices::openUrl(QUrl::fromLocalFile(config));});
    auto plugins=menuBar()->addMenu("插件(&P)");
    action(plugins,"打开插件目录",{},[this]{QDesktopServices::openUrl(QUrl::fromLocalFile(home+"/plugins"));});
    QDir dir(home+"/plugins");
    for(auto file:dir.entryList({"*.json"},QDir::Files)){
        auto spec=QJsonDocument::fromJson(textFile(dir.filePath(file)).toUtf8()).object();
        auto title=spec["name"].toString(),exe=spec["program"].toString();
        if(title.isEmpty()||exe.isEmpty())continue;
        action(plugins,title,{},[this,exe,spec]{
            if(!save(editor()))return;
            QStringList args;
            for(auto v:spec["args"].toArray())args<<v.toString().replace("{file}",editor()->file).replace("{root}",folder());
            if(QMessageBox::question(this,"运行受信任插件？",exe+"\n"+args.join("\n"))==QMessageBox::Yes)
                start(folder(),{{exe,args}});
        });
    }
}
void Window::problem(){
    auto id=QInputDialog::getText(this,"洛谷","题号",QLineEdit::Normal,"P1001").trimmed().toUpper();
    if(!QRegularExpression("^[A-Z0-9_]+$").match(id).hasMatch())return;
    QUrl url("https://www.luogu.com.cn/problem/"+id);
#if defined(HAVE_WEBVIEW) && (QT_FEATURE_webview_webview2_plugin == 1 || QT_FEATURE_webview_webengine_plugin == 1 || QT_FEATURE_webview_darwin_plugin == 1)
    auto web=new QWebView;
    auto container=QWidget::createWindowContainer(web);
    container->setAttribute(Qt::WA_DeleteOnClose);
    container->resize(900,720);container->show();web->setUrl(url);
#else
    QDesktopServices::openUrl(url);
#endif
}
void Window::agent(){
    QString endpoint=qEnvironmentVariable("SUPERDEV_AI_URL","https://api.openai.com/v1/chat/completions");
    QString key=qEnvironmentVariable("SUPERDEV_AI_KEY");
    QUrl url(endpoint);
    if(url.scheme()!="https"&&!(url.scheme()=="http"&&(url.host()=="localhost"||url.host()=="127.0.0.1")))return warn("AI 接口需要 HTTPS 或本地 HTTP");
    if(key.isEmpty()&&url.host()=="api.openai.com")return warn("请设置 SUPERDEV_AI_KEY 环境变量，或用 SUPERDEV_AI_URL 指向本地兼容服务。");
    auto task=QInputDialog::getMultiLineText(this,"AI 代码修改","确认后将当前文件全文和以下要求发送到 "+endpoint);
    if(task.trimmed().isEmpty())return;
    QPointer<Editor> target=editor();
    auto original=target->toPlainText();
    QJsonArray messages{
        QJsonObject{{"role","system"},{"content","Return the complete revised source file only. No Markdown or explanation."}},
        QJsonObject{{"role","user"},{"content",task+"\n\nSource:\n"+original}}};
    QJsonObject body{{"model",qEnvironmentVariable("SUPERDEV_AI_MODEL","gpt-4.1-mini")},{"messages",messages}};
    auto net=new QNetworkAccessManager(this);
    QNetworkRequest req(url);
    req.setTransferTimeout(120000);
    req.setHeader(QNetworkRequest::ContentTypeHeader,"application/json");
    if(!key.isEmpty())req.setRawHeader("Authorization","Bearer "+key.toUtf8());
    auto reply=net->post(req,QJsonDocument(body).toJson());
    statusBar()->showMessage("AI 正在生成修改…");
    connect(reply,&QNetworkReply::finished,this,[this,reply,target,original,net]{
        net->deleteLater();refresh();
        if(reply->error()!=QNetworkReply::NoError)return warn(reply->errorString());
        auto choices=QJsonDocument::fromJson(reply->readAll()).object()["choices"].toArray();
        auto code=choices.at(0).toObject()["message"].toObject()["content"].toString();
        if(code.isEmpty())return warn("接口未返回代码");
        bool ok;
        code=QInputDialog::getMultiLineText(this,"AI 修改预览","确定后替换原文，可撤销",code,&ok);
        if(!ok)return;
        if(!target||target->toPlainText()!=original)return warn("原文件已关闭或发生更改，未应用");
        auto c=target->textCursor();c.select(QTextCursor::Document);c.insertText(code);
    });
}

