#pragma once
#include "editor.h"

// clangd uses UTF-16 positions by default, as does QTextCursor.
class Language : public QObject {
    QProcess server;
    QByteArray incoming;
    int id=0;
    bool ready=false;
    QHash<int,std::function<void(QJsonValue)>> callbacks;
    QHash<QString,QPair<int,QString>> documents;
    void send(QString method,QJsonObject params,std::function<void(QJsonValue)> fn={});
    void read();
public:
    Language();
    ~Language();
    void configure(QString exe,QString compiler,QString root,QStringList args);
    bool sync(Editor *e);
    void close(QString path);
    bool request(Editor *e,QString method,std::function<void(QJsonValue)> fn);
    static QString detect();
};
