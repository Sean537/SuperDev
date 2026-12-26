#include "build.h"
#ifdef Q_OS_WIN
#include <windows.h>
#endif

QString Project::decode(QByteArray bytes,QString codec){
    if(bytes.isValidUtf8())return QString::fromUtf8(bytes);
#ifdef Q_OS_WIN
    const QMap<QString,UINT> codes{{"GB18030",54936},{"Big5",950},{"Windows-1252",1252},{"Shift_JIS",932},{"System",CP_ACP}};
    if(codes.contains(codec)){
        auto code=codes.value(codec);
        int size=MultiByteToWideChar(code,MB_ERR_INVALID_CHARS,bytes.constData(),bytes.size(),nullptr,0);
        if(!size)return {};
        QString out(size,Qt::Uninitialized);
        if(MultiByteToWideChar(code,MB_ERR_INVALID_CHARS,bytes.constData(),bytes.size(),reinterpret_cast<wchar_t*>(out.data()),size)!=size)return {};
        return out;
    }
#endif
    QStringDecoder decoder(codec.toLatin1().constData(),QStringConverter::Flag::Stateless);
    if(!decoder.isValid())return {};
    QString value=decoder(bytes);
    if(decoder.hasError()||value.contains(QChar::ReplacementCharacter))return {};
    return value;
}
QString Project::migrate(QString codec){
    QStringList issues;
    const QString rootPath=QFileInfo(root).canonicalFilePath()+"/";
    for(auto path:QStringList{file}+units){
        QFileInfo info(path);
        if(!info.exists()||info.isSymLink()||!info.canonicalFilePath().startsWith(rootPath))continue;
        if(path!=file&&!QStringList{"cpp","c","h","hh","hpp","cc","cxx","rc","inl","s"}.contains(info.suffix().toLower()))continue;
        QFile f(path);
        if(!f.open(QFile::ReadOnly)){issues<<path;continue;}
        auto bytes=f.readAll();f.close();
        if(bytes.isValidUtf8()||bytes.contains('\0'))continue;
        auto text=decode(bytes,codec);
        if(text.isNull()){issues<<path;continue;}
        QString backup=path+".pre-utf8.bak";
        for(int n=1;QFile::exists(backup);n++)backup=path+".pre-utf8."+QString::number(n)+".bak";
        if(!QFile::copy(path,backup)){issues<<path;continue;}
        auto encoded=text.toUtf8();
        QSaveFile out(path);
        if(!out.open(QFile::WriteOnly)||out.write(encoded)!=encoded.size()||!out.commit())issues<<path;
    }
    return issues.join('\n');
}
void Project::insertUnit(QString filename){
    auto abs=path(filename);
    if(units.contains(abs))return;
    units<<abs;
    auto key=QString("unit%1/").arg(units.size());
    auto ext=QFileInfo(abs).suffix().toLower();
    data[key+"filename"]=QDir::toNativeSeparators(QDir(root).relativeFilePath(abs));
    data[key+"compilecpp"]=ext=="c"?"0":"1";
    data[key+"compile"]=data[key+"link"]=ext.startsWith('h')?"0":"1";
    data[key+"priority"]="1000";
    data["project/unitcount"]=QString::number(units.size());
}
void Project::removeUnit(int index){
    if(index<0||index>=units.size())return;
    units.removeAt(index);
    auto old=data;
    for(auto key:old.keys()){
        auto m=QRegularExpression("^unit(\\d+)/(.*)$").match(key);
        if(m.hasMatch()&&m.captured(1).toInt()>index)data.remove(key);
    }
    for(auto key:old.keys()){
        auto m=QRegularExpression("^unit(\\d+)/(.*)$").match(key);
        if(m.hasMatch()&&m.captured(1).toInt()>index+1)
            data[QString("unit%1/").arg(m.captured(1).toInt()-1)+m.captured(2)]=old[key];
    }
    data["project/unitcount"]=QString::number(units.size());
}
QString Project::save(){
    // Preserve comments, spelling and unknown project fields, including third-party sections.
    data["project/ver"]="2";
    data["project/unitcount"]=QString::number(units.size());
    QString section;
    QStringList lines;
    auto left=data;
    auto extra=[&](QString section){
        for(auto key:left.keys())if(key.section('/',0,0)==section){
            lines<<key.section('/',1)+"="+left.take(key);
        }
    };
    bool skip=false;
    for(auto line:raw.split('\n')){
        if(line.endsWith('\r'))line.chop(1);
        auto t=line.trimmed();
        if(t.startsWith('[')&&t.endsWith(']')){
            extra(section);
            section=t.mid(1,t.size()-2).toLower();
            skip=QRegularExpression("^unit[0-9]+$").match(section).hasMatch()&&section.mid(4).toInt()>units.size();
        }
        if(skip)continue;
        auto eq=line.indexOf('=');
        if(eq>0&&!t.startsWith(';')&&!t.startsWith('#')){
            auto key=section+"/"+line.left(eq).trimmed().toLower();
            if(data.contains(key)){line=line.left(eq+1)+data[key];left.remove(key);}
            else if(section.startsWith("unit"))continue;
        }
        lines<<line;
    }
    extra(section);
    if(left.contains("project/ver")){lines<<"[Project]";extra("project");}
    while(!left.isEmpty()){
        auto section=left.firstKey().section('/',0,0);
        lines<<""<<"["+section+"]";extra(section);
    }
    auto bytes=(lines.join("\r\n").trimmed()+"\r\n").toUtf8();
    QSaveFile out(file);
    if(!out.open(QFile::WriteOnly)||out.write(bytes)!=bytes.size()||!out.commit())return out.errorString();
    raw=QString::fromUtf8(bytes);name=get("name",name);
    return {};
}
