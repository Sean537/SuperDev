#include "window.h"
void Window::print(QString message){
    log->appendOutput(message);
}
void Window::build(int mode){
    if(job.state()!=QProcess::NotRunning)return warn("请先停止当前任务");
    if(compiler->currentIndex()<0)return warn("请先添加编译器");
    Project p=project;
    if(p.file.isEmpty()){
        if(editor()->file.isEmpty()&&!save(editor()))return;
        p.parse(editor()->file);
    }
    if(mode!=1&&!saveAll())return;
    p.data["project/cstandard"]=settings.value("cstd","gnu17").toString();
    for(QString k:{"compiler","cppcompiler","linker"})p.data["project/"+k]=p.get(k)+" "+settings.value("flags/"+k).toString();
    if(p.get("usecustommakefile")=="1"&&mode!=1&&QMessageBox::question(this,"Makefile","确认执行项目提供的 Makefile？")!=QMessageBox::Yes)return;
    QList<Step> steps;
    QString out;
    auto err=p.plan(compiler->currentData().toString(),standard->currentText(),steps,out,mode==3);
    if(!err.isEmpty())return warn(err);
    if(mode==1)steps.clear();
    if(mode==4&&p.get("type","1")!="1")return warn("请使用控制台项目测试样例");
    if(mode&&p.get("type").toInt()<2){
        auto args=QProcess::splitCommand(p.get("commandline"));
        if(mode==3){
            QStringList commands{"-q","-ex","set pagination off","-ex","set confirm off","-ex","set print pretty on"};
            bool any=false;
            for(auto filename:p.units)for(auto line:breakpoints.value(filename)){
                commands<<"-ex"<<QString("break '%1':%2").arg(filename).arg(line);any=true;
            }
            for(auto w:watches)commands<<"-ex"<<("display "+w);
            commands<<"-ex"<<(any?"run":"start")<<"-ex"<<"info locals"<<"--args"<<out;
            steps.append({"gdb",commands+args});
        }
        else steps.append({out,args});
    }
    if(steps.isEmpty())return warn("库项目不能直接运行");
    if(external->isChecked()&&(mode==1||mode==2)&&steps.last().tool==out)
        steps.last().tool.prepend("@window:");
    if(mode==4)steps.last().tool.prepend("@sample:");
    start(p.root,steps);
}
void Window::start(QString dir,QList<Step> steps){
    if(job.state()!=QProcess::NotRunning)return warn("请先停止当前任务");
    bottom->show();bottom->setCurrentIndex(0);log->clearConsole();problems->clear();
    queue.clear();for(auto s:steps)queue.enqueue(s);
    auto env=QProcessEnvironment::systemEnvironment();
    env.remove("SUPERDEV_AI_KEY");
    if(compiler->currentIndex()>=0)
        env.insert("PATH",QFileInfo(compiler->currentData().toString()).absolutePath()+QDir::listSeparator()+env.value("PATH"));
    job.setProcessEnvironment(env);job.setWorkingDirectory(dir);
    next();
}
void Window::next(){
    if(queue.isEmpty())return;
    auto s=queue.dequeue();
    if(s.tool.startsWith("@sample:")){
        s.tool.remove(0,8);judging=true;actual.clear();answer=expected->toPlainText();
    }
    print("› "+s.tool+" "+s.args.join(' ')+"\n");
    if(s.tool.startsWith("@window:")){
        auto win=new QWidget(nullptr,Qt::Window);
        win->setAttribute(Qt::WA_DeleteOnClose);
        win->setWindowTitle(s.tool.mid(8));win->resize(800,480);
        auto layout=new QVBoxLayout(win);
        auto proc=new QProcess(win);
        auto output=new Terminal(proc);output->setFont(log->font());layout->addWidget(output);
        proc->setProcessEnvironment(job.processEnvironment());proc->setWorkingDirectory(job.workingDirectory());
        proc->setProcessChannelMode(QProcess::MergedChannels);
        connect(proc,&QProcess::readyRead,win,[=]{output->appendOutput(QString::fromUtf8(proc->readAll()));});
        connect(proc,&QProcess::finished,win,[=](int code){output->appendPlainText(QString("退出码 %1").arg(code));});
        connect(proc,&QProcess::errorOccurred,win,[=]{output->appendPlainText(proc->errorString());});
        win->show();output->setFocus();proc->start(s.tool.mid(8),s.args);return;
    }
    if(queue.isEmpty())log->setFocus();
    if(s.tool=="gdb"){
        auto path=QStandardPaths::findExecutable("gdb",job.processEnvironment().value("PATH").split(QDir::listSeparator()));
        if(!path.isEmpty())s.tool=path;
        if(!settings.value("gdb").toString().isEmpty())s.tool=settings.value("gdb").toString();
        debugBuffer.clear();side->show();side->setCurrentWidget(debugTree);
    }
    job.start(s.tool,s.args);
    if(judging){
        job.write(sampleInput->toPlainText().toUtf8());
        job.closeWriteChannel();
        limit.start(settings.value("limit",5).toInt()*1000);
    }
}
void Window::shell(){
#ifdef Q_OS_WIN
    start(folder(),{{settings.value("shell",qEnvironmentVariable("COMSPEC","cmd.exe")).toString(),{"/D","/Q"}}});
#else
    start(folder(),{{settings.value("shell",qEnvironmentVariable("SHELL","/bin/sh")).toString(),{"-i"}}});
#endif
}
void Window::smoke(){
    external->setChecked(false);
    bool sample=qEnvironmentVariableIsSet("SUPERDEV_TEST_SAMPLE");
    if(sample){sampleInput->setPlainText("19 23\n");expected->setPlainText("sum=42");}
    QTimer::singleShot(30000,this,[]{qApp->exit(9);});
    connect(&job,&QProcess::started,this,[this,sample]{
        if(!sample&&queue.isEmpty())job.write("19 23\n");
    });
    connect(&job,&QProcess::finished,this,[this,sample](int code){
        if(job.state()!=QProcess::NotRunning)return;
        QFile f(home+"/smoke.log");if(f.open(QFile::WriteOnly))f.write(log->toPlainText().toUtf8());
        grab().save(home+"/smoke.png");
        qApp->exit(code==0&&log->toPlainText().contains(sample?"样例通过":"sum=42")?0:2);
    });
    for(auto a:findChildren<QAction*>()){
        if(a->shortcut()==QKeySequence(sample?"Ctrl+F11":"F11")){a->trigger();return;}
    }
    qApp->exit(3);
}
