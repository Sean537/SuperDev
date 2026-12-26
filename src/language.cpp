#include "language.h"
QString Language::detect(){
    auto path=QStandardPaths::findExecutable("clangd");
#ifdef Q_OS_WIN
    if(path.isEmpty())for(QString location:{"C:/Program Files/LLVM/bin","H:/Qt/Tools/QtCreator/bin/clang/bin","C:/Qt/Tools/QtCreator/bin/clang/bin"}){
        auto file=location+"/clangd.exe";
        if(QFileInfo(file).isFile())return file;
    }
#endif
    return path;
}
Language::Language(){
    connect(&server,&QProcess::readyReadStandardOutput,this,&Language::read);
    connect(&server,&QProcess::finished,this,[this]{ready=false;callbacks.clear();documents.clear();});
    server.setStandardErrorFile(QProcess::nullDevice());
}
Language::~Language(){
    if(server.state()!=QProcess::NotRunning){
        server.disconnect(this);server.kill();server.waitForFinished(1000);
    }
}
void Language::configure(QString exe,QString compiler,QString root,QStringList args){
    if(server.state()!=QProcess::NotRunning){server.kill();server.waitForFinished(1000);}
    ready=false;callbacks.clear();documents.clear();incoming.clear();
    if(exe.isEmpty())return;
    auto environment=QProcessEnvironment::systemEnvironment();
    environment.remove("SUPERDEV_AI_KEY");
    if(!compiler.isEmpty())environment.insert("PATH",QFileInfo(compiler).absolutePath()+QDir::listSeparator()+environment.value("PATH"));
    server.setProcessEnvironment(environment);
    server.setWorkingDirectory(root);
    QStringList options{"--background-index=false","--clang-tidy=false","--limit-results=80","--log=error","-j=2","--pch-storage=memory"};
    if(!compiler.isEmpty())options<<"--query-driver="+compiler;
    server.start(exe,options);
    send("initialize",{{"processId",QCoreApplication::applicationPid()},{"rootUri",QUrl::fromLocalFile(root).toString(QUrl::FullyEncoded)},
        {"capabilities",QJsonObject{}},{"initializationOptions",QJsonObject{{"fallbackFlags",QJsonArray::fromStringList(args)}}}},
        [this](QJsonValue value){
            if(!value.isObject())return;
            send("initialized",{});ready=true;
        });
}
void Language::send(QString method,QJsonObject params,std::function<void(QJsonValue)> fn){
    QJsonObject msg{{"jsonrpc","2.0"},{"method",method},{"params",params}};
    if(fn){msg["id"]=++id;callbacks.insert(id,std::move(fn));}
    auto body=QJsonDocument(msg).toJson(QJsonDocument::Compact);
    server.write("Content-Length: "+QByteArray::number(body.size())+"\r\n\r\n"+body);
}
void Language::read(){
    incoming+=server.readAllStandardOutput();
    for(;;){
        int end=incoming.indexOf("\r\n\r\n");if(end<0)return;
        int len=incoming.left(end).split('\r').first().split(':').last().trimmed().toInt();
        if(len<1||len>32000000){server.kill();return;}
        if(incoming.size()<end+4+len)return;
        auto msg=QJsonDocument::fromJson(incoming.mid(end+4,len)).object();
        incoming.remove(0,end+4+len);
        if(msg.contains("method"))continue;
        auto cb=callbacks.take(msg["id"].toInt());if(cb)cb(msg["result"]);
    }
}
bool Language::sync(Editor* e){
    if(!ready||e->file.isEmpty())return false;
    auto uri=QUrl::fromLocalFile(e->file).toString(QUrl::FullyEncoded);
    auto& state=documents[uri];auto text=e->toPlainText();
    if(state.first&&state.second==text)return true;
    state.second=text;
    QJsonObject doc{{"uri",uri},{"version",++state.first}};
    if(state.first==1){
        doc["languageId"]=e->file.endsWith(".c")?"c":"cpp";doc["text"]=text;
        send("textDocument/didOpen",{{"textDocument",doc}});
    }else send("textDocument/didChange",{{"textDocument",doc},{"contentChanges",QJsonArray{QJsonObject{{"text",text}}}}});
    return true;
}
void Language::close(QString path){
    auto uri=QUrl::fromLocalFile(path).toString(QUrl::FullyEncoded);
    if(documents.remove(uri)&&ready)send("textDocument/didClose",{{"textDocument",QJsonObject{{"uri",uri}}}});
}
bool Language::request(Editor *e,QString method,std::function<void(QJsonValue)> fn){
    if(!sync(e))return false;
    auto uri=QUrl::fromLocalFile(e->file).toString(QUrl::FullyEncoded);
    auto c=e->textCursor();QPointer<Editor> target=e;
    QJsonObject pos{{"line",c.blockNumber()},{"character",c.positionInBlock()}};
    send("textDocument/"+method,{{"textDocument",QJsonObject{{"uri",uri}}},{"position",pos}},
        [target,fn,at=c.position(),revision=e->document()->revision()](QJsonValue result){
            if(target&&at==target->textCursor().position()&&revision==target->document()->revision())fn(result);
        });
    return true;
}
