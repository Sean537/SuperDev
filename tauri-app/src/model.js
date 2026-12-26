export const defaults={
 theme:'深海蓝',font:'Cascadia Mono, Consolas, monospace',size:16,line:1.7,tab:4,wrap:false,
 termSize:15,shell:navigator.userAgent.includes('Windows')?'cmd.exe':'/bin/sh',
 std:'gnu++20',cstd:'gnu17',flags:'',cflags:'',link:'',migrate:true,codec:'GB18030',recent:[],extensions:[],
 defaultLang:'cpp',templates:{
 cpp:'#include <iostream>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n',
 c:'#include <stdio.h>\n\nint main(void) {\n    return 0;\n}\n',
 py:'def main():\n    print("Hello, Super Dev!")\n\n\nif __name__ == "__main__":\n    main()\n',
 html:'<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="utf-8">\n  <title>Super Dev</title>\n  <style>body{font:20px system-ui; padding:10%; color:#235ccc}</style>\n</head>\n<body>\n  <h1>Hello, Web!</h1>\n</body>\n</html>',js:'console.log("Hello, JavaScript!")\n',css:'body {\n    font-family: system-ui;\n}\n'},
}
export const palettes={
 '深海蓝':['#101621','#161e2b','#1e293a','#2e3d54','#dde7f6','#98abc5','#69a6ff','#3479ed','#c9a5ff','#ffbe90','#6edac6','#e39af5','#7f9db0','#80bdff'],
 'VS Code Dark+':['#1e1e1e','#252526','#303033','#434346','#dedede','#acacb3','#69b9fa','#007acc','#569cd6','#ce9178','#4ec9b0','#b5cea8','#6a9955','#dcdcaa'],
 'Xcode Light':['#ffffff','#f2f4f8','#e7ebf2','#d5dae4','#1c2842','#596681','#1464d3','#196cda','#9b2393','#c41a16','#0b7078','#1c00cf','#597463','#326d74'],
 'Dev-C++ Classic':['#ffffff','#f2f1eb','#e8e7dc','#c8c8bf','#101010','#515a66','#275bb5','#215dbb','#000080','#0000cc','#006655','#842582','#008000','#003377'],
 'PyCharm Darcula':['#2b2b2b','#353739','#414446','#56585a','#cbd3db','#a1a7ab','#79adfa','#3f70b2','#cc7832','#6a8759','#b2bcd3','#6897bb','#909090','#ffc66d'],
 '紫夜':['#171424','#211c30','#2c2641','#41375c','#ebe3f9','#b6aaca','#ae93ff','#7655d2','#bda1ff','#ffb789','#67e7cb','#ff95c7','#998ca9','#87d9fb']
}
export const themes=['bg','panel','hover','border','text','muted','accent','blue','kw','string','type','num','comment','fn']
export const groups={
 file:['文件','new','project','open','folder','-','save','saveAs','saveAll','-','close','allClose'],
 edit:['编辑','undo','redo','-','cut','copy','paste','-','find','replace','goto','comment','format'],
 view:['视图','welcome','sidebar','panel','split','vertical','preview','palette','settings'],
 projectMenu:['项目','project','props','add','unload','-','configure','cmakeBuild','tools'],
 runMenu:['运行','build','run','go','external','stop','-','debug','continue','step','into','out','point','-','shell','sample'],
 gitMenu:['Git','git','init','changes','commit'],
 toolsMenu:['工具','tools','assistant','extensions','luogu','defaults','settings']
}
export const actions={
 assistant:['Sparkles','AI 代码修改'],
 configure:['Settings2','配置 CMake 工程'],cmakeBuild:['Boxes','构建 CMake 工程'],external:['ExternalLink','在独立终端中编译运行'],
 new:['FilePlus2','新建文件','Ctrl+N'],project:['FolderPlus','新建项目','Ctrl+Shift+N'],open:['FolderOpen','打开文件','Ctrl+O'],folder:['FolderTree','打开文件夹','Ctrl+K'],save:['Save','保存','Ctrl+S'],saveAs:['FileText','另存为','Ctrl+Shift+S'],saveAll:['SaveAll','全部保存','Ctrl+Alt+S'],close:['X','关闭标签','Ctrl+W'],allClose:['PanelTop','关闭全部'],
 undo:['Undo2','撤销','Ctrl+Z'],redo:['Redo2','重做','Ctrl+Y'],cut:['Scissors','剪切','Ctrl+X'],copy:['Copy','复制','Ctrl+C'],paste:['ClipboardPaste','粘贴','Ctrl+V'],find:['Search','查找','Ctrl+F'],replace:['Replace','替换','Ctrl+H'],goto:['MoveRight','转到行','Ctrl+G'],comment:['CodeXml','切换注释','Ctrl+/'],format:['AlignLeft','格式化','Ctrl+Alt+L'],
 welcome:['House','欢迎页'],sidebar:['PanelLeft','切换侧栏','Ctrl+B'],panel:['PanelBottom','切换面板','Ctrl+J'],split:['Columns2','向右分栏','Ctrl+\\'],vertical:['Rows2','向下分栏'],preview:['MonitorPlay','网页预览'],palette:['Command','命令面板','Ctrl+Shift+P'],settings:['Settings','设置','Ctrl+,'],
 props:['FileCog','项目属性','Alt+P'],add:['Plus','添加现有文件'],unload:['Unplug','关闭项目'],tools:['Boxes','工具中心'],
 build:['Hammer','编译','F9'],run:['Play','运行','F10'],go:['Play','编译运行','F11'],stop:['Square','停止','Shift+F5'],debug:['Bug','启动调试','F5'],continue:['ChevronsRight','继续','F6'],step:['StepForward','单步跳过','F8'],into:['ArrowDownToLine','单步进入','F7'],out:['ArrowUpFromLine','跳出','Shift+F8'],point:['Circle','切换断点','Ctrl+F8'],shell:['SquareTerminal','终端','Ctrl+`'],sample:['TestTube2','样例测试','Ctrl+F11'],
 git:['GitBranch','源代码管理','Ctrl+Shift+G'],init:['FolderGit2','初始化仓库'],changes:['GitPullRequest','显示差异'],commit:['GitCommitHorizontal','提交暂存区'],extensions:['Blocks','扩展'],luogu:['GraduationCap','洛谷题库','Ctrl+L'],defaults:['NotebookPen','默认源'],explorer:['Files','资源管理器','Ctrl+Shift+E'],search:['Search','全局搜索','Ctrl+Shift+F'],definition:['ArrowRight','到定义','F12'],implementation:['Braces','到实现','Ctrl+F12'],outline:['Layers','符号大纲'],refresh:['RefreshCw','刷新'],rename:['PenLine','重命名'],remove:['Minus','从项目移除'],reveal:['Folder','在文件管理器中显示'],copyPath:['Copy','复制路径'],move:['Columns2','移动到另一编辑组'],stage:['Plus','暂存'],unstage:['Minus','取消暂存'],setup:['Compass','初始引导']
}
export const standards=['gnu++11','gnu++14','gnu++17','gnu++20','gnu++23','gnu++26','c++17','c++20','c++23']
export const colors=['#579afa','#c798fe','#51d5b7','#fbab69','#fa719a','#69d1f9']
export function graph(log){
 const lanes=[]
 return log.map(([hash,parents,...data])=>{
  let lane=lanes.indexOf(hash)
  if(lane<0){lane=lanes.length;lanes.push(hash)}
  const before=lanes.slice()
  lanes.splice(lane,1)
  const next=parents.split(' ').filter(Boolean)
  lanes.splice(lane,0,...next.filter(x=>!lanes.includes(x)))
  const edges=[]
  before.forEach((id,i)=>{
   for(const key of i===lane?next:[id])edges.push([i,lanes.indexOf(key)])
  })
  return {lane,before,edges,hash,data}
 })
}
