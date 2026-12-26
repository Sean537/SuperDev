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
    p.data["project/compilersettings"]="0000003040111000000000001";
    CHECK(p.plan("g++","gnu++20",steps,out).isEmpty())
    CHECK(steps.first().args.contains("-O3")&&steps.first().args.contains("-std=c++11"))
    CHECK(steps.first().args.contains("-Wextra")&&steps.first().args.contains("-pipe"))
    p.data["project/overrideoutputname"]="a.cpp";
    CHECK(!p.plan("g++","gnu++20",steps,out).isEmpty())
}
