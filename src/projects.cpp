#include "window.h"

static QMap<QString,QString> templateFields(QString filename){
    QFile f(filename);QMap<QString,QString> map;
    if(!f.open(QFile::ReadOnly))return {};
    QString group;
    for(auto line:QString::fromUtf8(f.readAll()).split('\n')){
        auto t=line.trimmed();
        if(t.startsWith('['))group=t.mid(1,t.size()-2).toLower();
        else if(t.contains('='))map[group+"/"+t.section('=',0,0).toLower()]=t.section('=',1);
    }
    return map;
}
void Window::newProject(){
    QDialog dialog(this);dialog.resize(740,520);dialog.setWindowTitle(trUI("新建项目","New Project"));
    auto layout=new QVBoxLayout(&dialog);
    auto list=new QListWidget;list->setObjectName("catalog");list->setViewMode(QListView::IconMode);list->setResizeMode(QListView::Adjust);
    list->setMovement(QListView::Static);list->setGridSize({164,76});list->setIconSize({32,32});
    auto description=new QLabel;
    auto dir=QDir(home+"/Templates");
    for(auto path:dir.entryList({"*.template"},QDir::Files,QDir::Name)){
        auto spec=templateFields(dir.filePath(path));
        auto item=new QListWidgetItem(QIcon(home+"/Icons/"+spec["template/icon"]),spec["template/name"],list);
        item->setData(Qt::UserRole,dir.filePath(path));item->setToolTip(spec["template/description"]);
    }
    auto custom=new QListWidgetItem(glyph("file"),trUI("现有文件","Existing sources"),list);
    auto form=new QFormLayout;
    auto name=new QLineEdit("Contest");
    auto location=new QLineEdit(folder());
    auto lang=new QComboBox;lang->addItems({"C++","C"});lang->setCurrentText(settings.value("defaultLang","C++").toString());
    auto choose=new QPushButton(trUI("选择目录","Choose folder"));
    auto row=new QHBoxLayout;row->addWidget(location);row->addWidget(choose);
    connect(choose,&QPushButton::clicked,&dialog,[&]{auto p=QFileDialog::getExistingDirectory(&dialog,choose->text(),location->text());if(!p.isEmpty())location->setText(p);});
    form->addRow(trUI("项目名称","Project name"),name);form->addRow(trUI("父目录","Parent folder"),row);form->addRow(trUI("语言","Language"),lang);
    layout->addWidget(list);layout->addWidget(description);layout->addLayout(form);
    auto buttons=new QDialogButtonBox(QDialogButtonBox::Ok|QDialogButtonBox::Cancel);
    layout->addWidget(buttons);
    connect(list,&QListWidget::currentItemChanged,&dialog,[=](QListWidgetItem *item){if(item)description->setText(item->toolTip());});
    connect(buttons,&QDialogButtonBox::accepted,&dialog,&QDialog::accept);connect(buttons,&QDialogButtonBox::rejected,&dialog,&QDialog::reject);
    list->setCurrentRow(list->count()>2?1:0);
    if(!dialog.exec()||!list->currentItem())return;
    QString title=name->text().trimmed();
    if(title.isEmpty()||title=="."||title==".."||title.contains(QRegularExpression("[\\\\/:*?\"<>|]")))return warn("无效项目名");
    Project p;p.name=title;p.root=QDir(location->text()).absoluteFilePath(title);p.file=p.path(title+".dev");
    if(QFile::exists(p.root)||!QDir().mkpath(p.root))return warn("目录已存在或无法创建，请使用新项目名");
    auto spec=templateFields(list->currentItem()->data(Qt::UserRole).toString());
    for(auto k:spec.keys())if(k.startsWith("project/"))p.data[k]=spec[k];
    bool cpp=lang->currentIndex()==0;
    p.data["project/name"]=title;p.data["project/filename"]=title+".dev";p.data["project/iscpp"]=cpp?"1":"0";
    if(list->currentItem()==custom){
        p.data["project/type"]="1";
        for(auto path:QFileDialog::getOpenFileNames(this,"选择文件",folder()))p.insertUnit(path);
    }else{
        auto source=[&](QString file){
            for(auto f:dir.entryList(QDir::Files))if(f.compare(file,Qt::CaseInsensitive)==0)return dir.filePath(f);
            return QString();
        };
        auto icon=p.get("icon");
        if(!icon.isEmpty()&&!QFile::copy(home+"/Icons/"+icon,p.path(icon)))p.data.remove("project/icon");
        for(int i=0;i<spec["project/unitcount"].toInt();i++){
            auto prefix=QString("unit%1/").arg(i)+(cpp?"cpp":"c");
            auto file=spec[prefix+"name"];
            if(file.isEmpty())continue;
            if(QFileInfo(file).fileName()!=file||!QFile::copy(source(spec[prefix]),p.path(file)))return warn("模板文件无法创建 "+file);
            p.insertUnit(file);
        }
        if(spec["template/name"]=="Animation Example")for(QString asset:{"ball.bmp","ballmask.bmp"})QFile::copy(source(asset),p.path(asset));
    }
    auto err=p.save();if(!err.isEmpty())return warn(err);
    open(p.file);
}
void Window::projectOptions(){
    if(project.file.isEmpty())return warn(trUI("请先打开 .dev 项目","Open a .dev project first"));
    Project p=project;
    QDialog dlg(this);dlg.resize(890,580);dlg.setWindowTitle(trUI("项目设置","Project Settings")+" · "+p.name);
    auto layout=new QVBoxLayout(&dlg);auto pages=new QTabWidget;layout->addWidget(pages);
    QVector<std::function<void()>> apply;
    auto page=[&](QString name){
        auto area=new QScrollArea;auto body=new QWidget;
        area->setWidget(body);area->setWidgetResizable(true);pages->addTab(area,name);
        auto form=new QFormLayout(body);form->setSpacing(14);form->setContentsMargins(24,24,24,24);return form;
    };
    auto field=[&](QFormLayout *form,QString title,QString key,bool check=false){
        if(check){
            auto box=new QCheckBox(title);box->setChecked(p.data[key]=="1");form->addRow(box);
            apply<<[&,box,key]{p.data[key]=box->isChecked()?"1":"0";};
        }else{
            auto text=new QLineEdit(p.data[key]);form->addRow(title,text);
            apply<<[&,text,key]{p.data[key]=text->text();};
        }
    };
    auto general=page(trUI("常规","General"));
    field(general,trUI("项目名","Name"),"project/name");
    auto type=new QComboBox;type->addItems({"Windows GUI","Console","Static Library","Dynamic Library"});type->setCurrentIndex(p.get("type","1").toInt());
    general->addRow(trUI("项目类型","Type"),type);
    auto icon=new QComboBox;icon->addItem(trUI("无图标","No icon"),"");
    QDir icons(home+"/Icons");
    for(auto f:icons.entryList({"*.ico"},QDir::Files))icon->addItem(QIcon(icons.filePath(f)),f,icons.filePath(f));
    if(!p.get("icon").isEmpty()){icon->addItem(QIcon(p.path(p.get("icon"))),p.get("icon"),p.path(p.get("icon")));icon->setCurrentIndex(icon->count()-1);}
    auto browse=new QPushButton(trUI("选择图标","Choose icon"));
    connect(browse,&QPushButton::clicked,&dlg,[&]{auto path=QFileDialog::getOpenFileName(&dlg,"ICO",p.root,"Icons (*.ico)");if(!path.isEmpty()){icon->addItem(QIcon(path),path,path);icon->setCurrentIndex(icon->count()-1);}});
    general->addRow(browse,icon);
    field(general,"C++","project/iscpp",true);field(general,trUI("命令行参数","Arguments"),"project/commandline");
    auto table=new QTableWidget(p.units.size(),8);pages->addTab(table,trUI("项目文件","Units"));
    table->setHorizontalHeaderLabels({"File","Folder","Compile","C++","Link","Priority","BuildCmd","Override"});
    QStringList keys{"filename","folder","compile","compilecpp","link","priority","buildcmd","overridebuildcmd"};
    for(int i=0;i<p.units.size();i++)for(int j=0;j<keys.size();j++){
        auto k=QString("unit%1/").arg(i+1)+keys[j];
        auto item=new QTableWidgetItem;
        if((j>=2&&j<=4)||j==7){
            auto fallback=j==7||(j==3&&p.units[i].endsWith(".c"))?"0":"1";
            item->setCheckState(p.data.value(k,fallback)=="1"?Qt::Checked:Qt::Unchecked);
            item->setFlags(item->flags()&~Qt::ItemIsEditable);
        }
        else item->setText(p.data.value(k,j==5?"1000":""));
        table->setItem(i,j,item);
    }
    table->resizeColumnsToContents();
    auto compilerPage=page(trUI("编译器选项","Compiler options"));
    auto options=p.get("compilersettings").leftJustified(25,'0');
    auto choice=[&](int i,QString label,QStringList names){
        auto pick=new QComboBox;pick->addItems(names);
        auto c=options[i];auto value=c.isDigit()?c.digitValue():c.unicode()-'a'+2;
        pick->setCurrentIndex(qBound(0,value,pick->count()-1));compilerPage->addRow(label,pick);
        apply<<[&,i,pick]{auto n=pick->currentIndex();options[i]=QChar(n<2?'0'+n:'a'+n-2);};
    };
    choice(6,trUI("优化等级","Optimization"),{"Default","-O1","-O2","-O3","-Ofast","-Os","-Og"});
    choice(7,trUI("目标架构","Architecture"),{"Default","32 bit","64 bit"});
    choice(8,trUI("原版语言选项","Legacy dialect"),{"Default","c90","c99","c++98","c++11","gnu90","gnu99","gnu++98","gnu++11"});
    auto cpus=QString("Default native i386 i486 i586 i686 pentium pentium-mmx pentiumpro pentium2 pentium3 pentium4 core2 corei7 corei7-avx k6 k6-2 k6-3 athlon athlon-tbird athlon-4 athlon-xp athlon-mp k8 k8-sse3 barcelona bdver1").split(' ');
    choice(3,"-march",cpus);choice(4,"-mtune",cpus);
    choice(5,trUI("指令集","Instruction set"),QString("Default mmx 3dnow sse sse2 sse3 ssse3 sse4 sse4a sse4.1 sse4.2 avx fma4 xop aes").split(' '));
    const QMap<int,QString> switches{{0,"ANSI (-ansi)"},{1,"-fno-asm"},{2,"-traditional-cpp"},{9,"-w"},{10,"-Wall"},{11,"-Wextra"},{12,"-pedantic"},{13,"-fsyntax-only"},{14,"-Werror"},{15,"-Wfatal-errors"},{16,"-pg"},{17,"-lobjc"},{18,"-g3"},{19,"-nostdlib"},{20,"-mwindows"},{21,"-s"},{22,"-fverbose-asm"},{23,"-S"},{24,"-pipe"}};
    for(auto i:switches.keys()){
        auto box=new QCheckBox(switches[i]);box->setChecked(options[i]=='1');compilerPage->addRow(box);
        apply<<[&,box,i]{options[i]=box->isChecked()?'1':'0';};
    }
    apply<<[&]{p.data["project/compilersettings"]=options;};
    auto flags=page(trUI("编译与链接","Build"));
    for(QString k:{"Compiler","CppCompiler","Linker","Includes","Libs","ObjFiles","ResourceIncludes","MakeIncludes"})field(flags,k,"project/"+k.toLower());
    field(flags,"Use custom Makefile","project/usecustommakefile",true);field(flags,"Makefile","project/custommakefile");
    auto output=page(trUI("输出","Output"));
    for(QString k:{"ExeOutput","ObjectOutput","LogOutput","HostApplication","PrivateResource"})field(output,k,"project/"+k.toLower());
    field(output,"Override output","project/overrideoutput",true);field(output,"File name","project/overrideoutputname");
    auto version=page(trUI("版本信息","Version"));
    field(version,"Auto-increment build","versioninfo/autoincbuildnr",true);
    field(version,"Sync product version","versioninfo/syncproduct",true);
    field(version,"Include version info","project/includeversioninfo",true);field(version,"Support XP themes","project/supportxpthemes",true);
    for(QString k:{"Major","Minor","Release","Build","LanguageID","CharsetID","CompanyName","FileDescription","FileVersion","InternalName","LegalCopyright","LegalTrademarks","OriginalFilename","ProductName","ProductVersion"})field(version,k,"versioninfo/"+k.toLower());
    auto buttons=new QDialogButtonBox(QDialogButtonBox::Ok|QDialogButtonBox::Cancel);layout->addWidget(buttons);
    connect(buttons,&QDialogButtonBox::accepted,&dlg,&QDialog::accept);connect(buttons,&QDialogButtonBox::rejected,&dlg,&QDialog::reject);
    if(!dlg.exec())return;
    for(auto f:apply)f();
    p.data["project/type"]=QString::number(type->currentIndex());
    auto src=icon->currentData().toString();
    if(src.startsWith(icons.absolutePath()+"/")){
        auto dest=p.path(QFileInfo(src).fileName());
        if(!QFile::exists(dest)&&!QFile::copy(src,dest))return warn("无法复制图标");
        src=dest;
    }
    p.data["project/icon"]=src.isEmpty()?QString():QDir(p.root).relativeFilePath(src);
    for(int i=0;i<p.units.size();i++)for(int j=0;j<keys.size();j++){
        auto item=table->item(i,j);auto key=QString("unit%1/").arg(i+1)+keys[j];
        p.data[key]=((j>=2&&j<=4)||j==7)?QString::number(item->checkState()==Qt::Checked):item->text();
        if(j==0&&item->text().isEmpty())return warn("文件名不能为空");
    }
    auto err=p.save();if(!err.isEmpty())return warn(err);open(p.file);
}
