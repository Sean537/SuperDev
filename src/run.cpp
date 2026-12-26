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
        p.data["project/commandline"]=settings.value("arguments").toString();
    }
    if(mode!=1&&!saveAll())return;
    p.data["project/cstandard"]=settings.value("cstd","gnu17").toString();
    for(QString k:{"compiler","cppcompiler","linker"})p.data["project/"+k]=p.get(k)+" "+settings.value("flags/"+k).toString();
    bool custom=p.get("usecustommakefile")=="1";
    for(auto key:p.data.keys())if(key.endsWith("/overridebuildcmd")&&p.data[key]=="1")custom=true;
    if(custom&&mode!=1&&QMessageBox::question(this,"Makefile","确认执行项目提供的自定义构建命令？")!=QMessageBox::Yes)return;
    if(!project.file.isEmpty()&&mode!=1&&mode!=5&&p.data.value("versioninfo/autoincbuildnr")=="1"){
        auto key=QString("versioninfo/build");
        p.data[key]=QString::number(p.data.value(key).toInt()+1);
        if(p.data.value("versioninfo/syncproduct")=="1"){
            QStringList parts;
            for(QString name:{"major","minor","release","build"})parts<<p.data.value("versioninfo/"+name,"0");
            p.data["versioninfo/productversion"]=parts.join('.');
        }
        for(auto k:p.data.keys())if(k.startsWith("versioninfo/"))project.data[k]=p.data[k];
        auto err=project.save();if(!err.isEmpty())return warn(err);
    }
    QList<Step> steps;
    QString out;
    auto err=p.plan(compiler->currentData().toString(),standard->currentText(),steps,out,mode==3);
    if(!err.isEmpty())return warn(err);
    if(out.isEmpty()){if(mode==1)return warn("当前项目仅检查语法或生成汇编");return start(p.root,steps);}
    if(mode==5){
        QList<Step> checks;
        for(auto step:steps)if(step.args.contains("-c")){
            auto idx=step.args.lastIndexOf("-o");if(idx>=0)step.args.remove(idx,2);
            step.args.replace(step.args.indexOf("-c"),"-fsyntax-only");checks<<step;
        }
        if(checks.isEmpty())return warn("当前项目没有可检查的源文件");
        return start(p.root,checks);
    }
    if(mode==1)steps.clear();
    if(mode==4&&p.get("type","1")!="1")return warn("请使用控制台项目测试样例");
    if(mode&&p.get("type").toInt()==3&&!p.get("hostapplication").isEmpty())out=p.path(p.get("hostapplication"));
    if(mode&&(p.get("type").toInt()<2||(p.get("type").toInt()==3&&!p.get("hostapplication").isEmpty()))){
        auto args=QProcess::splitCommand(p.get("commandline"));
        if(mode==3){
            QStringList commands{"set pagination off","set confirm off","set print pretty on","file \""+out+"\""};
            if(!args.isEmpty())commands<<"set args "+p.get("commandline").replace('\n',' ');
            bool any=false;
            for(auto filename:p.units)for(auto line:breakpoints.value(filename)){
                commands<<QString("break '%1':%2").arg(filename).arg(line);any=true;
            }
            for(auto w:watches)commands<<("display "+w);
            commands<<(any?"run":"start")<<"info locals";
            if(!QDir().mkpath(p.root+"/.superdev"))return warn("无法创建调试目录");
            auto script=QString(".superdev/debug-%1.gdb").arg(QCoreApplication::applicationPid());
            QSaveFile f(p.path(script));
            if(!f.open(QIODevice::WriteOnly)||f.write((commands.join("\n")+"\n").toUtf8())<0||!f.commit())return warn(f.errorString());
            steps.append({"gdb",{"-q","-x",script}});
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
    if(!shellView){
        shellView=new Terminal(&shellProcess);
        bottom->addTab(shellView,glyph("terminal"),"Shell");
        shellProcess.setProcessChannelMode(QProcess::MergedChannels);
        connect(&shellProcess,&QProcess::readyRead,this,[this]{
            auto bytes=shellProcess.readAll();shellView->appendOutput(bytes.isValidUtf8()?QString::fromUtf8(bytes):QString::fromLocal8Bit(bytes));
        });
        connect(&shellProcess,&QProcess::finished,this,[this]{shellView->appendOutput("\n[Shell exited]\n");});
        connect(&shellProcess,&QProcess::errorOccurred,this,[this]{shellView->appendOutput(shellProcess.errorString()+"\n");});
    }
    shellView->setFont(log->font());bottom->show();bottom->setCurrentWidget(shellView);shellView->setFocus();
    if(shellProcess.state()!=QProcess::NotRunning)return;
    shellProcess.setWorkingDirectory(folder());
    auto env=QProcessEnvironment::systemEnvironment();env.remove("SUPERDEV_AI_KEY");
    if(compiler->currentIndex()>=0)env.insert("PATH",QFileInfo(compiler->currentData().toString()).absolutePath()+QDir::listSeparator()+env.value("PATH"));
    shellProcess.setProcessEnvironment(env);
#ifdef Q_OS_WIN
    auto path=settings.value("shell",qEnvironmentVariable("COMSPEC","cmd.exe")).toString();
    shellProcess.start(path,path.endsWith("cmd.exe",Qt::CaseInsensitive)?QStringList{"/D","/Q"}:QStringList{});
#else
    shellProcess.start(settings.value("shell",qEnvironmentVariable("SHELL","/bin/sh")).toString(),{"-i"});
#endif
}
void Window::smoke(){
    external->setChecked(false);
    auto test=qEnvironmentVariable("SUPERDEV_VERIFY");
    if(!test.isEmpty()){
        QTimer::singleShot(35000,this,[]{qApp->exit(9);});
        if(test=="shell"){
            shell();
            QTimer::singleShot(400,this,[this]{
                for(auto ch:QString("echo SuperDevShell\nexit\n")){
                    QKeyEvent ev(QEvent::KeyPress,ch=='\n'?Qt::Key_Return:ch.unicode(),Qt::NoModifier,QString(ch));
                    QApplication::sendEvent(shellView,&ev);
                }
            });
            connect(&shellProcess,&QProcess::finished,this,[this](int code){
                QFile f(home+"/shell.log");if(f.open(QFile::WriteOnly))f.write(shellView->toPlainText().toUtf8());
                qApp->exit(!code&&shellView->toPlainText().count("SuperDevShell")>=2?0:3);
            });
            return;
        }
        if(test=="git"){
            for(auto a:findChildren<QAction*>())if(a->objectName()=="icon-git")a->trigger();
            QTimer::singleShot(2000,this,[this]{
                grab().save(home+"/git.png");
                qApp->exit(history->topLevelItemCount()==3&&history->topLevelItem(2)->childCount()>0&&!history->topLevelItem(2)->child(0)->data(0,Qt::UserRole+4).toString().isEmpty()?0:2);
            });
            return;
        }
        if(test=="setup"){
            QTimer::singleShot(500,this,[this]{
                auto dialog=QApplication::activeModalWidget();
                if(!dialog)return;
                auto chooser=dialog->findChild<QComboBox*>();
                auto configured=QDir::fromNativeSeparators(qEnvironmentVariable("SUPERDEV_TEST_COMPILER"));
                if(chooser&&!configured.isEmpty())chooser->setEditText(configured);
                for(auto b:dialog->findChildren<QPushButton*>())if(b->isDefault()){b->click();return;}
            });
            showFirstRun();
            qApp->exit(compiler->currentIndex()>=0?0:5);return;
        }
        if(test=="language"){
            auto e=editor();
            e->setPlainText("struct Demo { int member; };\nint add(int a, int b) { return a+b; }\nint main(){ Demo value; value.; return add(1,2); }\n");
            auto poll=new QTimer(this);poll->start(600);
            connect(poll,&QTimer::timeout,this,[this,e,poll]{
                if(!language.sync(e))return;
                poll->stop();
                QTimer::singleShot(1400,this,[this,e]{
                    e->jump(3,31);
                    language.request(e,"completion",[this,e](QJsonValue result){
                        auto bytes=QJsonDocument(result.toObject()).toJson();
                        QFile f(home+"/language.log");if(f.open(QFile::WriteOnly))f.write(bytes);
                        if(!bytes.contains("member"))return qApp->exit(4);
                        e->jump(3,41);
                        language.request(e,"definition",[](QJsonValue v){
                            auto target=v.toArray().at(0).toObject();
                            qApp->exit(target["range"].toObject()["start"].toObject()["line"].toInt()==1?0:5);
                        });
                    });
                });
            });
            return;
        }
        if(test=="gui"){
            auto capture=[&](QString name){
                QTimer::singleShot(350,this,[this,name]{
                    auto d=qobject_cast<QDialog*>(QApplication::activeModalWidget());
                    if(d){d->grab().save(home+"/"+name+".png");d->reject();}
                });
            };
            capture("welcome");showFirstRun();
            capture("preferences");settingsPage();
            capture("catalog");newProject();
            if(!project.file.isEmpty()){capture("options");projectOptions();}
            symbols();splitEditor();
            side->setCurrentWidget(outline);grab().save(home+"/split.png");
            qApp->exit(mirror->document()==editor()->document()&&!symbolIndex.isEmpty()?0:4);return;
        }
        if(test=="debug"){
            toggleBreakpoint(editor(),7);
            auto poll=new QTimer(this);poll->start(350);
            connect(poll,&QTimer::timeout,this,[this,poll]{
                QFile f(home+"/debug.log");if(f.open(QFile::WriteOnly))f.write(log->toPlainText().toUtf8());
                if(editor()->stopped==7){
                    poll->stop();grab().save(home+"/debug.png");job.write("quit\n");
                    QTimer::singleShot(500,this,[]{qApp->exit(0);});
                }
            });
            build(3);return;
        }
        if(test=="luogu"){
            problem();
            auto click=[this](QString label){
                for(auto b:browserPanel->findChildren<QPushButton*>())if(b->text()==label)b->click();
            };
            click("原题");
            QTimer::singleShot(4000,this,[click]{click("获取题面");});
            auto poll=new QTimer(this);poll->start(500);
            connect(poll,&QTimer::timeout,this,[this]{
                QFile f(home+"/problem.log");if(f.open(QFile::WriteOnly))f.write(browserPanel->findChild<QTextBrowser*>()->toPlainText().left(300).toUtf8());
                if(expected->toPlainText().trimmed()=="50"){
                    grab().save(home+"/luogu.png");qApp->exit(0);
                }
            });return;
        }
    }
    bool sample=qEnvironmentVariableIsSet("SUPERDEV_TEST_SAMPLE");
    if(sample){sampleInput->setPlainText("19 23\n");expected->setPlainText("sum=42");}
    QTimer::singleShot(30000,this,[]{qApp->exit(9);});
    connect(&job,&QProcess::started,this,[this,sample]{
        if(!sample&&queue.isEmpty()){
            for(auto ch:QString("19 23\n")){
                QKeyEvent ev(QEvent::KeyPress,ch=='\n'?Qt::Key_Return:ch.unicode(),Qt::NoModifier,QString(ch));
                QApplication::sendEvent(log,&ev);
            }
        }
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
