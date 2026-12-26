#include "window.h"

void Window::samples(){
    auto page=new QWidget;
    auto grid=new QGridLayout(page);
    auto run=new QPushButton("测试样例   Ctrl+F11");
    auto load=new QPushButton("导入题目 JSON");
    grid->addWidget(cases,0,0);
    grid->addWidget(load,0,1);
    grid->addWidget(run,0,2);
    grid->addWidget(sampleInput,1,0,1,2);
    grid->addWidget(expected,1,2);
    grid->setColumnStretch(0,1);grid->setColumnStretch(2,1);
    sampleInput->setPlaceholderText("标准输入");
    expected->setPlaceholderText("预期输出");
    bottom->addTab(page,"样例测试");
    limit.setSingleShot(true);
    connect(&limit,&QTimer::timeout,this,[this]{print("\n超时\n");job.kill();});
    connect(run,&QPushButton::clicked,this,[this]{build(4);});
    connect(cases,&QComboBox::currentIndexChanged,this,[this](int i){
        if(i<0)return;
        auto data=cases->itemData(i).toStringList();
        sampleInput->setPlainText(data.value(0));expected->setPlainText(data.value(1));
    });
    cases->addItem("自定义");
    connect(load,&QPushButton::clicked,this,[this]{
        auto path=QFileDialog::getOpenFileName(this,"洛谷题目数据或 Competitive Companion JSON",folder(),"JSON (*.json);;所有文件 (*)");
        if(path.isEmpty())return;
        auto obj=QJsonDocument::fromJson(textFile(path).toUtf8()).object();
        auto data=obj.value("tests").toArray();
        if(data.isEmpty())data=obj.value("samples").toArray();
        if(data.isEmpty())data=obj.value("currentData").toObject().value("problem").toObject().value("samples").toArray();
        if(data.isEmpty())data=obj.value("data").toObject().value("problem").toObject().value("samples").toArray();
        loadSamples(data);
    });
}
void Window::loadSamples(QJsonArray data){
        QList<QStringList> pairs;
        for(auto entry:data){
            auto a=entry.toArray();
            auto o=entry.toObject();
            if(a.size()==2&&a.at(0).isString()&&a.at(1).isString())pairs.append(QStringList{a.at(0).toString(),a.at(1).toString()});
            else if(o.value("input").isString()&&o.value("output").isString())pairs.append(QStringList{o["input"].toString(),o["output"].toString()});
        }
        if(pairs.isEmpty())return warn("没有找到有效样例");
        cases->clear();
        for(auto pair:pairs)cases->addItem(QString("样例 %1").arg(cases->count()+1),pair);
}
