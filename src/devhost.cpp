#include "build.h"
// Short-lived JSON bridge, no GUI or resident Qt runtime.
int main(int argc,char** argv){
    QCoreApplication app(argc,argv);
    auto args=app.arguments();
    if(args.size()<3)return 2;
    QString op=args[1];
    Project p;
    auto error=p.parse(args[2],args.value(6,"GB18030"));
    QJsonObject reply;
    if(error.isEmpty()&&op=="open"&&args.value(3)=="migrate")
        reply["skipped"]=p.migrate(args.value(6,"GB18030"));
    if(error.isEmpty()&&op=="update"){
        QFile in;if(!in.open(stdin,QIODevice::ReadOnly))return 3;
        auto edits=QJsonDocument::fromJson(in.readAll()).object();
        for(auto key:edits.keys()){
            auto value=edits[key].toString();
            if(key.startsWith('+'))p.insertUnit(value);
            else if(key.startsWith('-'))p.removeUnit(p.units.indexOf(value));
            else if(p.data.contains(key)||key.startsWith("project/")||key.startsWith("versioninfo/")||
                    QRegularExpression("^unit[1-9][0-9]*/(folder|compile|compilecpp|link|priority)$").match(key).hasMatch())
                p.data[key]=value.replace('\n',"_@@_").remove('\r');
        }
        error=p.save();
    }
    if(error.isEmpty()&&op=="build"){
        QList<Step> steps;
        QString out;
        p.data["project/cstandard"]=args.value(7,"gnu17");
        p.data["project/cppcompiler"]=p.get("cppcompiler")+" "+args.value(8);
        p.data["project/compiler"]=p.get("compiler")+" "+args.value(9);
        p.data["project/linker"]=p.get("linker")+" "+args.value(10);
        error=p.plan(args[3],args[4],steps,out,args[5]=="debug");
        QJsonArray list;
        for(auto s:steps)list.append(QJsonObject{{"tool",s.tool},{"args",QJsonArray::fromStringList(s.args)}});
        reply["steps"]=list;reply["output"]=out;
        reply["arguments"]=QJsonArray::fromStringList(QProcess::splitCommand(p.get("commandline")));
    }
    reply["error"]=error;reply["name"]=p.name;reply["root"]=p.root;
    reply["units"]=QJsonArray::fromStringList(p.units);reply["file"]=p.file;
    QJsonObject fields;
    for(auto it=p.data.cbegin();it!=p.data.cend();it++)fields[it.key()]=it.value();
    reply["fields"]=fields;
    auto bytes=QJsonDocument(reply).toJson(QJsonDocument::Compact);
    fwrite(bytes.constData(),1,bytes.size(),stdout);
    return 0;
}
