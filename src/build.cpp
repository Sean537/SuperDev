#include "build.h"
QString Project::path(QString s) const {
    return QDir::cleanPath(QDir(root).absoluteFilePath(s.replace('\\','/')));
}
QString Project::parse(QString filename,QString codec) {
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
    QString content=raw=decode(bytes,codec);
    if(content.isNull())return "无法可靠解码项目文件，请在设置中选择原编码";
    QString section;
    for(auto line:content.split('\n')){
        line=line.trimmed();
        if(line.startsWith('[')&&line.endsWith(']')) section=line.mid(1,line.size()-2).toLower();
        else if(auto i=line.indexOf('='); i>0)
            data[section+"/"+line.left(i).trimmed().toLower()]=line.mid(i+1).trimmed();
    }
    int count=get("unitcount").toInt();
    if(!data.contains("project/unitcount")||count<0||count>50000) return "无效的 UnitCount 或不支持的旧版项目";
    for(int i=1;i<=count;++i){
        auto s=data.value(QString("unit%1/filename").arg(i));
        if(s.isEmpty()) return QString("Unit%1 缺少文件名").arg(i);
        units<<path(s);
    }
    if(get("ver")=="0"||data.contains("project/noconsole")){
        data["project/type"]=get("noconsole")=="0"?"1":get("isdll")=="1"?"3":"0";
        data["project/includes"]=get("includedirs");
        data["project/compiler"]=get("compileroptions");
        data["project/iscpp"]=get("use_gpp");
    }
    name=get("name",name);
    return {};
}
QString Project::plan(QString compiler,QString standard,QList<Step>& steps,QString& output,bool debug) const {
    steps.clear();

    // Index order follows the compiler options in Orwell Dev-C++ 5.11.
    auto options=get("compilersettings");
    auto choice=[&](int i){
        if(i>=options.size())return 0;
        auto ch=options[i];
        return ch>='a'&&ch<='z'?int(ch.unicode()-'a'+2):qMax(0,ch.digitValue());
    };
    QStringList compileFlags,linkFlags;
    auto cpu=QString(" native i386 i486 i586 i686 pentium pentium-mmx pentiumpro pentium2 pentium3 pentium4 core2 corei7 corei7-avx k6 k6-2 k6-3 athlon athlon-tbird athlon-4 athlon-xp athlon-mp k8 k8-sse3 barcelona bdver1").split(' ');
    auto feature=QString(" mmx 3dnow sse sse2 sse3 ssse3 sse4 sse4a sse4.1 sse4.2 avx fma4 xop aes").split(' ');
    if(choice(3)>0&&choice(3)<cpu.size())compileFlags<<"-march="+cpu[choice(3)];
    if(choice(4)>0&&choice(4)<cpu.size())compileFlags<<"-mtune="+cpu[choice(4)];
    if(choice(5)>0&&choice(5)<feature.size())compileFlags<<"-m"+feature[choice(5)];
    const QStringList switches={"-ansi","-fno-asm","-traditional-cpp","","","","","","",
        "-w","-Wall","-Wextra","-pedantic","","-Werror","-Wfatal-errors","-pg","-lobjc",
        "-g3","-nostdlib","-mwindows","-s","-fverbose-asm","","-pipe"};
    for(int i=0;i<switches.size();++i){
        if(choice(i)!=1||switches[i].isEmpty()||(debug&&i==21))continue;
        if(i!=17&&i!=21)compileFlags<<switches[i];
        if(i>=16&&i<=21)linkFlags<<switches[i];
    }
    bool partial=choice(13)||choice(23);
    if(choice(7)==1||choice(7)==2){
        QString width=choice(7)==1?"-m32":"-m64";
        compileFlags<<width;linkFlags<<width;
    }
    auto optimization=QStringList{"-O2","-O1","-O2","-O3","-Ofast","-Os","-Og"}.value(choice(6),"-O2");
    auto dialect=QStringList{"","c90","c99","c++98","c++11","gnu90","gnu99","gnu++98","gnu++11"}.value(choice(8));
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
    output=QDir::cleanPath(output);
    auto sameOutput=[&](const QString &source){
        return output==source || (QFile::exists(output)&&QFileInfo(output)==QFileInfo(source));
    };
    if(target.isEmpty()||sameOutput(file))return "无效输出路径";
    for(auto src:units)if(sameOutput(src))return "输出不能覆盖源文件";
    if(get("usecustommakefile")=="1"){
        if(!QFileInfo(path(get("custommakefile"))).isFile())return "找不到 Makefile";
#ifdef Q_OS_WIN
        steps.append({tool("mingw32-make"),{"-f",path(get("custommakefile"))}});
#else
        steps.append({"make",{"-f",path(get("custommakefile"))}});
#endif
        return {};
    }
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
            if(unit(i,"overridebuildcmd")=="1"&&!unit(i,"buildcmd").isEmpty()){
                auto makefile=folder+"/unit-"+QString::number(i)+".mk";
                QSaveFile f(makefile);if(!f.open(QFile::WriteOnly))return f.errorString();
                auto relative=[&](QString file){return QDir(root).relativeFilePath(file).replace(" ","\\ ");};
                QString body="CXX = \""+compiler+"\"\nCC = \""+tool("gcc")+"\"\n";
                body+=relative(out)+": "+relative(src)+"\n\t"+unit(i,"buildcmd").replace("<CRTAB>","\n\t")+"\n";
                if(f.write(body.toUtf8())<0||!f.commit())return f.errorString();
#ifdef Q_OS_WIN
                steps.append({tool("mingw32-make"),{"-B","-f",makefile}});
#else
                steps.append({"make",{"-B","-f",makefile}});
#endif
            }
            else if(ext=="rc") steps.append({tool("windres"),dirs("resourceincludes","-I")+QStringList{"-i",src,"-O","coff","-o",out}});
            else {
                QStringList args{debug?"-O0":optimization,"-g"};
                if(options.isEmpty())args<<"-Wall";
                args+=compileFlags;
                if(type==3) args<<"-fPIC";
                auto lang=cxx?standard:get("cstandard","gnu17");
                if(!dialect.isEmpty()&&dialect.contains("++")==cxx)lang=dialect;
                if(ext!="s") args<<"-x"<<(cxx?"c++":"c")<<"-std="+lang;
                args+=dirs("includes","-I")+flags(cxx?"cppcompiler":"compiler");
                if(choice(13))args<<"-fsyntax-only"<<src;
                else if(choice(23))args<<"-S"<<src<<"-o"<<out+".s";
                else args<<"-c"<<src<<"-o"<<out;
                steps.append({tool(cxx?"g++":"gcc"),args});
            }
        }
        if(unit(i,"link","1")=="1"){
            cpp|=cxx;
            objects<<out;
        }
    }
    if(partial){output.clear();return {};}
    auto icon=get("icon");
    if(!icon.isEmpty()||get("includeversioninfo")=="1"||get("supportxpthemes")=="1"){
        auto rc=folder+"/superdev-icon.rc",res=folder+"/superdev-icon.o";
        QSaveFile resource(rc);
        if(!resource.open(QFile::WriteOnly))return resource.errorString();
        QString text;
        if(!icon.isEmpty()){
            if(!QFile::exists(path(icon)))return "项目图标不存在 "+icon;
            text+="A ICON \""+path(icon)+"\"\n";
        }
        if(get("supportxpthemes")=="1"){
            auto manifest=folder+"/superdev.manifest";
            QSaveFile xml(manifest);
            if(!xml.open(QFile::WriteOnly))return xml.errorString();
            xml.write(R"xml(<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
 <assemblyIdentity type="win32" name="SuperDev.Application" version="1.0.0.0" processorArchitecture="*"/>
 <dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" publicKeyToken="6595b64144ccf1df" language="*" processorArchitecture="*"/></dependentAssembly></dependency>
</assembly>)xml");
            if(!xml.commit())return xml.errorString();
            text+="1 24 \""+manifest+"\"\n";
        }
        if(get("includeversioninfo")=="1"){
            auto ver=[&](QString k,QString def=""){return data.value("versioninfo/"+k.toLower(),def);};
            QStringList nums;
            for(QString k:{"major","minor","release","build"})nums<<QString::number(ver(k).toUShort());
            auto version=nums.join(',');
            auto lang=ver("languageid","1033").toUShort(),cp=ver("charsetid","1252").toUShort();
            QString block=QString("%1%2").arg(lang,4,16,QChar('0')).arg(cp,4,16,QChar('0'));
            text+="1 VERSIONINFO\nFILEVERSION "+version+"\nPRODUCTVERSION "+version+"\nFILETYPE "+QString::number(type==3?2:type==2?7:1);
            text+="\n{\n BLOCK \"StringFileInfo\" {\n BLOCK \""+block+"\" {\n";
            for(QString k:{"CompanyName","FileVersion","FileDescription","InternalName","LegalCopyright","LegalTrademarks","OriginalFilename","ProductName","ProductVersion"}){
                auto value=ver(k).replace("\\","\\\\").replace("\"","\"\"");
                text+=" VALUE \""+k+"\", \""+value+"\\0\"\n";
            }
            text+="}}\n BLOCK \"VarFileInfo\" { VALUE \"Translation\", "+QString::number(lang)+", "+QString::number(cp)+" }\n}\n";
        }
        if(resource.write(text.toUtf8())<0)return resource.errorString();
        if(!resource.commit())return resource.errorString();
        steps.append({tool("windres"),{"--codepage=65001","-i",rc,"-O","coff","-o",res}});
        objects<<res;
    }
    objects+=dirs("objfiles","");
    if(objects.isEmpty()) return "没有可链接的文件";
    if(type==2) steps.append({tool("ar"),QStringList{"rcs",output}+objects});
    else {
        if(type==3) objects<<"-shared";
#ifdef Q_OS_WIN
        if(type==0) objects<<"-mwindows";
#endif
        objects+=linkFlags+dirs("libs","-L")+flags("linker");
        objects<<"-o"<<output;
        steps.append({tool(cpp?"g++":"gcc"),objects});
    }
    return {};
}
