#include "build.h"
QString Project::path(QString s) const {
    return QDir::cleanPath(QDir(root).absoluteFilePath(s.replace('\\','/')));
}
QString Project::parse(QString filename) {
    *this={};
    QFileInfo info(filename);
    root=info.absolutePath();
    file=info.absoluteFilePath();
    name=info.completeBaseName();
    if(info.suffix().toLower()!="dev") {
        units<<file;
        return {};
    }
    QFile input(file);
    if(!input.open(QFile::ReadOnly)) return input.errorString();
    auto bytes=input.readAll();
    QString content=bytes.isValidUtf8()?QString::fromUtf8(bytes):QString::fromLocal8Bit(bytes);
    QString section;
    for(auto line:content.split('\n')){
        line=line.trimmed();
        if(line.startsWith('[')&&line.endsWith(']')) section=line.mid(1,line.size()-2).toLower();
        else if(auto i=line.indexOf('='); i>0)
            data[section+"/"+line.left(i).trimmed().toLower()]=line.mid(i+1).trimmed();
    }
    int count=get("unitcount").toInt();
    if(count<1||count>50000) return "无效的 UnitCount 或不支持的旧版项目";
    for(int i=1;i<=count;++i){
        auto s=data.value(QString("unit%1/filename").arg(i));
        if(s.isEmpty()) return QString("Unit%1 缺少文件名").arg(i);
        units<<path(s);
    }
    name=get("name",name);
    return {};
}
QString Project::plan(QString compiler,QString standard,QList<Step>& steps,QString& output,bool debug) const {
    steps.clear();
    if(get("usecustommakefile")=="1") return "暂不支持自定义 Makefile";
    auto tool=[&](QString n){
        if(n=="g++") return compiler;
        if(compiler.contains("clang++")&&n=="gcc") n="clang";
#ifdef Q_OS_WIN
        n+=".exe";
#endif
        return QFileInfo(compiler).absoluteDir().filePath(n);
    };
    auto flags=[&](QString k){return QProcess::splitCommand(get(k).replace("_@@_"," "));};
    auto dirs=[&](QString k,QString prefix){
        QStringList result;
        for(auto d:get(k).split(QRegularExpression("[;,]"),Qt::SkipEmptyParts))
            result<<prefix+path(d.trimmed().remove('"'));
        return result;
    };
    auto type=get("type","1").toInt();
    QString suffix;
#ifdef Q_OS_WIN
    suffix=".exe";
#endif
    if(type==2) suffix=".a";
    if(type==3) {
#ifdef Q_OS_WIN
        suffix=".dll";
#else
        suffix=".so";
#endif
    }
    auto base=QFileInfo(file).completeBaseName();
    auto target=get("overrideoutput")=="1"?get("overrideoutputname"):base+suffix;
    output=QDir(path(get("exeoutput","."))).absoluteFilePath(target.replace('\\','/'));
    if(target.isEmpty()||units.contains(output)||output==file) return "无效输出路径";
    auto obj=get("objectoutput");
    auto folder=path(obj.isEmpty()?".superdev/"+base:obj);
    if(!QDir().mkpath(folder)||!QDir().mkpath(QFileInfo(output).absolutePath())) return "无法创建输出目录";
    QStringList objects;
    bool cpp=false;
    QList<int> order;
    for(int i=0;i<units.size();i++) order<<i;
    auto unit=[&](int i,QString key,QString def=""){return data.value(QString("unit%1/").arg(i+1)+key,def);};
    std::stable_sort(order.begin(),order.end(),[&](int a,int b){
        return unit(a,"priority","1000").toInt()>unit(b,"priority","1000").toInt();
    });
    for(auto i:order){
        auto src=units[i], ext=QFileInfo(src).suffix().toLower();
        if(!QStringList{"c","cpp","cc","cxx","rc","s"}.contains(ext)) continue;
        auto out=folder+"/"+base+"-"+QString::number(i)+".o";
        bool cxx=unit(i,"compilecpp",ext=="c"||ext=="s"?"0":"1")=="1";
        if(unit(i,"compile","1")=="1"){
            if(unit(i,"overridebuildcmd")=="1") return "不支持自定义构建命令 "+src;
            if(ext=="rc") steps.append({tool("windres"),dirs("resourceincludes","-I")+QStringList{"-i",src,"-O","coff","-o",out}});
            else {
                QStringList args{"-Wall",debug?"-Og":"-O2","-g"};
                if(type==3) args<<"-fPIC";
                if(ext!="s") args<<"-x"<<(cxx?"c++":"c")<<(cxx?"-std="+standard:"-std=gnu17");
                args+=dirs("includes","-I")+flags(cxx?"cppcompiler":"compiler");
                args<<"-c"<<src<<"-o"<<out;
                steps.append({tool(cxx?"g++":"gcc"),args});
            }
        }
        if(unit(i,"link","1")=="1"){
            cpp|=cxx;
            objects<<out;
        }
    }
    objects+=dirs("objfiles","");
    if(objects.isEmpty()) return "没有可链接的文件";
    if(type==2) steps.append({tool("ar"),QStringList{"rcs",output}+objects});
    else {
        if(type==3) objects<<"-shared";
#ifdef Q_OS_WIN
        if(type==0) objects<<"-mwindows";
#endif
        objects+=dirs("libs","-L")+flags("linker");
        objects<<"-o"<<output;
        steps.append({tool(cpp?"g++":"gcc"),objects});
    }
    return {};
}
