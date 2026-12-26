#pragma once
#include <QtCore>
struct Step { QString tool; QStringList args; };
struct Project {
    QString root, name, file;
    QMap<QString,QString> data;
    QStringList units;
    QString get(QString key, QString fallback = {}) const {
        return data.value("project/"+key.toLower(),fallback);
    }
    QString path(QString s) const;
    QString parse(QString filename);
    QString plan(QString compiler,QString standard,QList<Step>& steps,QString& output,bool debug=false) const;
};
