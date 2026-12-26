#include "../src/build.h"
#define CHECK(x) if(!(x)) { fprintf(stderr,"Failed: %s\n",#x); return __LINE__; }
int main(int argc,char**argv){
    QCoreApplication app(argc,argv);
    Project p;
    CHECK(p.parse(app.arguments().at(1)).isEmpty())
    CHECK(p.name=="TestProject" && p.units.size()==1 && QFile::exists(p.units.first()))
    QTemporaryDir tmp;
    CHECK(tmp.isValid())
    auto write=[&](QString n,QByteArray data){
        QFile f(tmp.filePath(n));
        return f.open(QFile::WriteOnly)&&f.write(data)==data.size();
    };
    CHECK(write("a b.dev","[Project]\nUnitCount=4\nCppCompiler=-DX=4_@@_-DY=3\nOverrideOutput=1\nOverrideOutputName=result.exe\n[Unit1]\nFileName=a.cpp\n[Unit2]\nFileName=b.c\nCompileCpp=0\n[Unit3]\nFileName=skip.cpp\nCompile=0\nLink=0\n[Unit4]\nFileName=res.rc\n"))
    CHECK(write("a.cpp","extern \"C\" int b(); int main(){return X+Y-b();}"))
    CHECK(write("b.c","int b(void){return 7;}"))
    CHECK(write("res.rc","1 RCDATA { 1,2,3 }\n"))
    CHECK(p.parse(tmp.filePath("a b.dev")).isEmpty())
#ifndef Q_OS_WIN
    p.units.removeLast();
#endif
    QString out;
    QList<Step> steps;
    CHECK(p.plan(QStandardPaths::findExecutable("g++"),"gnu++20",steps,out).isEmpty())
    CHECK(steps.size()==p.units.size())
    for(auto s:steps){
        qInfo()<<s.tool<<s.args;
        CHECK(QProcess::execute(s.tool,s.args)==0)
    }
    CHECK(QProcess::execute(out,{})==0)
#ifdef Q_OS_WIN
    p.data["project/includeversioninfo"]="1";p.data["project/supportxpthemes"]="1";
    p.data["versioninfo/companyname"]="测试";
    p.data["project/icon"]=QFileInfo(app.arguments().at(1)).absoluteDir().absoluteFilePath("../../../Icons/Windows.ico");
    CHECK(p.plan(QStandardPaths::findExecutable("g++"),"gnu++20",steps,out).isEmpty())
    CHECK(QProcess::execute(steps.at(3).tool,steps.at(3).args)==0)
    CHECK(QProcess::execute(steps.last().tool,steps.last().args)==0)
#endif
    p.data["project/compilersettings"]="0000003040111000000000001";
    CHECK(p.plan("g++","gnu++20",steps,out).isEmpty())
    CHECK(steps.first().args.contains("-O3")&&steps.first().args.contains("-std=c++11"))
    CHECK(steps.first().args.contains("-Wextra")&&steps.first().args.contains("-pipe"))
    p.data["project/overrideoutputname"]="a.cpp";
    CHECK(!p.plan("g++","gnu++20",steps,out).isEmpty())
    CHECK(write("old.dev","; custom header\r\n[Project]\r\nVer=2\r\nName=\xd6\xd0\xce\xc4\r\nUnitCount=1\r\nCustomKey=77\r\n[Unit1]\r\nFileName=old.cpp\r\n[Extension]\r\nX=2\r\n"))
    CHECK(write("old.cpp","//\xd6\xd0\xce\xc4\r\n"))
#ifdef Q_OS_WIN
    CHECK(p.parse(tmp.filePath("old.dev")).isEmpty())
    CHECK(p.name=="中文"&&p.migrate().isEmpty())
    CHECK(QFile::exists(tmp.filePath("old.dev.pre-utf8.bak")))
    CHECK(QFile::exists(tmp.filePath("old.cpp.pre-utf8.bak")))
    QFile converted(tmp.filePath("old.cpp"));CHECK(converted.open(QFile::ReadOnly))
    CHECK(converted.readAll()==QString("//中文\r\n").toUtf8())
    p.insertUnit("a.cpp");p.removeUnit(0);
    p.data["project/name"]="测试项目";
    CHECK(p.save().isEmpty())
    CHECK(p.parse(tmp.filePath("old.dev")).isEmpty())
    CHECK(p.name=="测试项目"&&p.get("customkey")=="77"&&p.data.value("extension/x")=="2")
    CHECK(p.units.size()==1&&p.units[0].endsWith("a.cpp")&&p.raw.contains("; custom header"))
#endif
    Project created;created.root=tmp.path();created.file=tmp.filePath("created.dev");
    created.data["project/name"]="New";created.insertUnit("a.cpp");
    CHECK(created.save().isEmpty())
    CHECK(p.parse(created.file).isEmpty()&&p.name=="New"&&p.units.size()==1)
}
