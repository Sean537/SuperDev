import './style.css'
import {invoke,isTauri} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {getCurrentWindow} from '@tauri-apps/api/window'
import {ic,esc,base,dir,ext,fileIcon} from './icons'
import {actions,groups,defaults,palettes,themes,standards,graph,colors} from './model'
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)]
const native=isTauri()
const api=async(op,a={})=>{
 if(native)return invoke('dispatch',{op,a})
 if(op==='init')return {home:'',tools:[],args:[],prefs:JSON.parse(localStorage.getItem('studio')||'{}')}
 if(op==='prefs')return localStorage.setItem('studio',JSON.stringify(a))
 if(op==='list')return []
 throw Error('本地文件与工具链需要在 Super Dev 桌面端使用')
}
const ctx=await api('init')
const p=Object.assign(structuredClone(defaults),ctx.prefs)
p.templates={...defaults.templates,...p.templates}
function detect(){
 const find=re=>ctx.tools.find(t=>re.test(base(t)))
 p.compilers=[...new Set([...(p.compilers||[]),...ctx.tools.filter(t=>/^(g\+\+|clang\+\+)(\.exe)?$/i.test(base(t)))])]
 p.compiler ||=p.compilers[0]||''
 p.python ||=find(/^python3?(\.exe)?$/i)||'python'
 p.node ||=find(/^node(\.exe)?$/i)||'node'
 p.git ||=find(/^git(\.exe)?$/i)||'git'
 p.format ||=find(/^clang-format(\.exe)?$/i)||'clang-format'
 p.cmake ||=find(/^cmake(\.exe)?$/i)||'cmake'
 p.gdb ||=find(/^gdb(\.exe)?$/i)||'gdb'
}
detect()
let saving=Promise.resolve()
const persist=()=>saving=saving.catch(()=>{}).then(()=>api('prefs',p))
const btn=(id,text=false,cls='')=>{const [icon,name,key]=actions[id];return `<button class="${cls}" data-act="${id}" title="${name} ${key||''}" aria-label="${name}">${ic(icon,cls.includes('nav')?22:18)}${text?name:''}</button>`}
const opt=(list,selected,fn=x=>x)=>list.map(x=>`<option value="${esc(x)}" ${selected===x?'selected':''}>${esc(fn(x))}</option>`).join('')
const toolName=x=>x?base(dir(dir(x)))+' · '+base(x).replace(/\.exe$/i,''):'选择编译器'
const pick=(kind='file',name='',path=root)=>api('pick',{kind,name,path})
const read=path=>api('read',{path})
const exec=(tool,args,cwd=root,input='',bin=dir(p.compiler))=>api('exec',{tool,args,cwd,input,bin})
let toastTimer
function toast(msg,error=false){
 const el=$('#toast');if(!el)return
 el.innerHTML=ic(error?'TriangleAlert':'CheckCircle2',18)+`<span>${esc(msg?.message||msg)}</span>`
 el.className='visible '+(error?'error':'')
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='',error?8000:3300)
}
window.onunhandledrejection=e=>{toast(e.reason,true);console.error(e.reason)}
function theme(){
 let palette=palettes[p.theme]||p.extensions.flatMap(x=>x.themes||[]).find(x=>x.name===p.theme)?.colors||palettes['深海蓝']
 const s=document.documentElement.style
 themes.forEach((k,i)=>s.setProperty('--'+k,palette[i]))
 s.setProperty('--font',p.font);s.setProperty('--size',p.size+'px');s.setProperty('--line',p.line)
 document.body.classList.toggle('light',parseInt(palette[0].slice(1,3),16)>155)
 s.setProperty('--side',p.sideWidth+'px');s.setProperty('--bottom',p.bottomHeight+'px')
}
p.sideWidth ||=265;p.bottomHeight ||=255
theme()
let root='',proj=null,side='explorer',current=0,vertical=false,serial=0,opened=new Set,context={},currentPanel='run',settingsView=null
const sets=[{docs:[],active:null,view:null},{docs:[],active:null,view:null}]
const all=()=>sets.flatMap(g=>g.docs)
const active=()=>sets[current].active
const view=()=>sets[current].view
const code=()=>import('./editor')
const shortcut=k=>p.keys?.[k]||actions[k]?.[2]||''
const toolRow=[['new','open','folder','save','saveAll'],['undo','redo','cut','copy','paste'],['find','replace','format'],['build','debug','step','point'],['shell','preview']]
$('#app').innerHTML=`<header>
 <div class="menurow"><img src="/mark.svg" width="25"><b>Super Dev</b>
 ${Object.entries(groups).map(([id,[name]])=>`<button data-menu="${id}">${name}</button>`).join('')}
 <div class="grow"></div><button class="command" data-act="palette">${ic('Search',15)}<span>搜索命令</span><kbd>Ctrl ⇧ P</kbd></button>
 ${btn('sidebar')}${btn('panel')}${btn('settings')}</div>
 <div class="toolrow">${toolRow.map(group=>`<div class="toolgroup">${group.map(id=>btn(id)).join('')}</div>`).join('')}<div class="grow"></div>
 <select id="compiler" aria-label="编译器"></select><select id="std" aria-label="语言标准">${opt(standards,p.std)}</select>
 <button class="primary mainRun" data-act="go">${ic('Play',16)}<span>编译运行</span><kbd>F11</kbd></button>${btn('stop')}</div>
</header>
<main><nav>${['explorer','search','git','debug','outline','extensions','tools','luogu'].map(k=>btn(k,false,'nav')).join('')}<div class="grow"></div>${btn('welcome',false,'nav')}${btn('settings',false,'nav')}</nav>
 <aside><div id="side"></div><div class="sash" id="sideHandle"></div></aside>
 <div id="studio"><div id="groups">${sets.map((g,i)=>`<section data-group="${i}"><div class="tabrow"><div class="tabs"></div>${btn('split')}${btn('vertical')}</div><div class="surface"></div></section>`).join('<div class="sash" id="splitHandle"></div>')}</div>
 <div id="bottom" hidden><div class="sash" id="bottomHandle"></div><div class="panelbar">${[['run','Play','运行'],['shell','SquareTerminal','终端'],['problems','TriangleAlert','问题'],['sample','TestTube2','样例测试'],['log','ScrollText','输出']].map(([k,i,t])=>`<button data-panel="${k}">${ic(i,15)}${t}</button>`).join('')}<div class="grow"></div><button id="clear" title="清屏">${ic('Trash2')}</button><button id="maximize" title="展开">${ic('Maximize2')}</button><button data-act="panel">${ic('X')}</button></div>
 <div class="panel" id="run"></div><div class="panel" id="shell"></div><div class="panel" id="problems"></div><div class="panel" id="sample"><div><select id="cases"><option>自定义样例</option></select><button data-act="sample" class="primary">${ic('Play')} 测试</button></div><textarea id="stdin" placeholder="标准输入"></textarea><textarea id="expected" placeholder="预期输出"></textarea><pre id="actual">等待运行</pre></div><pre class="panel" id="log"></pre></div>
 </div></main>
<footer><button data-act="git">${ic('GitBranch',15)}<span id="branch">Git</span></button><button data-act="props" id="projectName"></button><div class="grow"></div><span id="position"></span><span id="encoding"></span><span id="language">Super Dev</span><button data-act="tools">${ic('Boxes',15)} 工具中心</button></footer><div id="toast"></div>`
function compilers(){
 $('#compiler').innerHTML=opt(p.compilers,p.compiler,toolName)+`<option value="">配置工具链…</option>`
 $('#compiler').title=p.compiler
 $('#std').value=p.std
}
compilers()
$('#compiler').onchange=e=>{if(!e.target.value){compilers();return setup()}p.compiler=e.target.value;persist();compilers()}
$('#std').onchange=e=>{p.std=e.target.value;persist()}
function onResize(handle,fn){
 $(handle).onpointerdown=e=>{
  const h=e.currentTarget;h.setPointerCapture(e.pointerId);document.body.classList.add('resizing')
  h.onpointermove=fn
  h.onlostpointercapture=()=>{h.onpointermove=null;document.body.classList.remove('resizing');persist()}
 }
}
onResize('#sideHandle',e=>{p.sideWidth=Math.max(195,Math.min(innerWidth*.48,e.clientX-50));document.documentElement.style.setProperty('--side',p.sideWidth+'px')})
onResize('#bottomHandle',e=>{p.bottomHeight=Math.max(135,Math.min(innerHeight*.7,innerHeight-e.clientY-26));document.documentElement.style.setProperty('--bottom',p.bottomHeight+'px')})
onResize('#splitHandle',e=>{const r=$('#groups').getBoundingClientRect();$('#groups').style.setProperty('--ratio',Math.min(78,Math.max(22,100*(vertical?(e.clientY-r.y)/r.height:(e.clientX-r.x)/r.width)))+'%')})
function dismiss(){settingsView?.destroy();settingsView=null;$('#overlays').replaceChildren()}
function dialog(title,icon,body,cls=''){
 dismiss();$('#overlays').innerHTML=`<div class="backdrop"><article class="dialog ${cls}"><div class="dialogHead">${ic(icon,21)}<b>${esc(title)}</b><div class="grow"></div><button data-dismiss>${ic('X')}</button></div>${body}</article></div>`
 $('[data-dismiss]').onclick=dismiss
 return $('.dialog')
}
function ask(title,value='',description='',choices=[['yes','确定'],['cancel','取消']]){
 return new Promise(resolve=>{
  const el=dialog(title,'Info',`<div class="pad">${description?`<p>${esc(description)}</p>`:''}${value===null?'':`<input id="answer" value="${esc(value)}">`}<div class="end">${choices.map(([id,t],i)=>`<button data-answer="${id}" class="${!i?'primary':'soft'}">${t}</button>`).join('')}</div></div>`,'small')
  const done=v=>{dismiss();resolve(v)}
  const cancel=()=>done(null)
  $('[data-dismiss]',el).onclick=cancel
  el.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();cancel()}if(e.key==='Enter'&&e.target.id==='answer')$('[data-answer]',el).click()}
  $$('[data-answer]',el).forEach(b=>b.onclick=()=>done(b.dataset.answer==='cancel'?null:value===null?b.dataset.answer:$('#answer').value))
  const entry=$('#answer')||$('[data-answer]',el);entry.focus();entry.select?.()
 })
}
function popup(ids,x,y,info={}){
 $('#popup')?.remove();context=info
 const m=document.createElement('div');m.id='popup'
 m.innerHTML=ids.filter(id=>id==='-'||actions[id]).map(id=>id==='-'?'<hr>':`<button data-act="${id}">${ic(actions[id][0])}${actions[id][1]}<span class="grow"></span><kbd>${esc(shortcut(id))}</kbd></button>`).join('')
 document.body.append(m);m.style.left=Math.max(4,Math.min(innerWidth-m.offsetWidth-6,x))+'px';m.style.top=Math.max(4,Math.min(innerHeight-m.offsetHeight-6,y))+'px'
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#popup'))$('#popup')?.remove()})
document.addEventListener('click',e=>{
 let b=e.target.closest('[data-menu],[data-act],[data-panel]')
 if(!b)return
 let {menu,act,panel}=b.dataset
 if(menu){let r=b.getBoundingClientRect();popup(groups[menu].slice(1),r.x,r.bottom+4);return}
 if(act){let info=b.closest('#popup')?context:{};$('#popup')?.remove();dispatch(act,info)}
 if(panel)showPanel(panel)
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){ $('#popup')?.remove();$('[data-dismiss]')?.click();return}
 if($('.dialog')||e.target.matches('input,textarea,select')&&!e.target.closest('.cm-editor')||e.target.closest('.xterm')&&!(e.key.startsWith('F')||e.ctrlKey&&e.key==='j'))return
 let key=(e.ctrlKey||e.metaKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+(e.key.length===1?e.key.toUpperCase():e.key)
 const act=Object.keys(actions).find(k=>shortcut(k).toLowerCase()===key.toLowerCase())
 if(!act||['undo','redo','copy','paste','cut','find','replace','comment'].includes(act)&&e.target.closest('.cm-editor'))return
 e.preventDefault();e.stopPropagation();dispatch(act)
},true)
function recent(path){
 if(!path)return
 p.recent=[path,...p.recent.filter(x=>x!==path)].slice(0,14);persist()
}
function footer(){
 const d=active()
 $('#projectName').textContent=proj?.name||base(root)||'未打开文件夹'
 $('#position').textContent=d?.line?`行 ${d.line}，列 ${d.col}`:''
 $('#encoding').textContent=d&&!d.special?(d.encoding||'UTF-8')+'  '+(d.crlf?'CRLF':'LF'):''
 $('#language').textContent=d?({cpp:'C++',py:'Python',js:'JavaScript',html:'HTML',dev:'Dev-C++'}[ext(d.name)]||ext(d.name)):'Super Dev'
}
function tabUI(){
 const split=sets[1].docs.length>0||sets[1].empty
 $('#groups').classList.toggle('split',!!split);$('#groups').classList.toggle('vertical',vertical)
 $$('section[data-group]').forEach((el,i)=>{
  let g=sets[i];el.classList.toggle('focused',i===current)
  let bar=$('.tabs',el);let left=bar.scrollLeft
  bar.innerHTML=g.docs.length?g.docs.map(d=>`<div class="tab ${g.active===d?'selected':''}" data-tab="${d.id}" draggable="true" title="${esc(d.path||d.name)}">${d.special?ic(d.icon):fileIcon(d.name)}<span>${esc(d.name)}</span><button data-close>${ic(d.dirty?'Circle':'X',14,d.dirty?'dirty':'')}</button></div>`).join(''):`<div class="tab selected">${ic(i?'Columns2':'House')}${i?'新编辑组':'欢迎使用'}${i?`<button data-collapse>${ic('X',14)}</button>`:''}</div>`
  bar.scrollLeft=left
 })
 footer()
}
function focus(i){current=i;$$('section[data-group]').forEach((el,k)=>el.classList.toggle('focused',k===i));footer()}
function surface(i){return $(`section[data-group="${i}"] .surface`)}
function release(i){
 let g=sets[i]
 if(g.view){if(g.active)g.active.state=g.view.state;g.view.destroy();g.view=null}
}
async function display(i=0,d=null,grab=true){
 const g=sets[i];release(i);g.active=d;let node=surface(i);node.replaceChildren()
 if(grab)focus(i)
 tabUI()
 if(!d)return welcome(node,i)
 if(d.special)return d.render(node)
 let {create}=await code()
 if(g.active!==d||g.view)return
 node.innerHTML=`<div class="crumb">${ic('Folder',14)}${esc(base(dir(d.path))||'未保存')} ${ic('ChevronRight',14)}${fileIcon(d.name)}${esc(d.name)}<div class="grow"></div>${['html','htm'].includes(ext(d.name))?btn('preview',true):''}</div><div class="editor"></div>`
 g.view=create($('.editor',node),d,p,()=>{if(!$('[data-tab="'+d.id+'"] .dirty'))tabUI()},(kind,data)=>{
  let index=sets.findIndex(x=>x.active===d)
  if(index<0)return
  if(kind==='focus')focus(index)
  if(kind==='pos'){[d.line,d.col]=data;footer()}
  if(kind==='context')popup(['definition','implementation','-','cut','copy','paste','comment','format','-','point','move'],data.clientX,data.clientY)
  if(kind==='definition')navigate(false)
  if(kind==='hint')hint()
  if(kind==='unhint')$('#hint')?.remove()
  if(kind==='zoom'){p.size=Math.max(10,Math.min(36,p.size+data));theme();persist()}
  if(kind==='point')renderSide('debug')
 })
 g.view.configure();if(grab)g.view.focus()
 $('[data-tab="'+d.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
async function add(doc,i=current){
 const d={id:++serial,points:new Set,...doc};sets[i].docs.push(d);await display(i,d)
 if(side==='explorer')renderSide(side)
 return d
}
async function open(path,i=current){
 if(!path)return
 if(ext(path)==='dev'){
   let data=await api('project',{args:['open',path,p.migrate?'migrate':'','', '',p.codec]})
   proj=data;root=data.root;opened.clear();recent(path);footer();renderSide('explorer')
   if(data.skipped)toast('未转换：'+data.skipped,true)
   let first=data.units.find(f=>/(\.c|\.cpp|\.cc|\.cxx)$/i.test(f));if(first)await open(first,i)
   return
 }
 const existing=all().find(d=>d.path===path)
 if(existing)return display(sets.findIndex(g=>g.docs.includes(existing)),existing)
 const file=await read(path);recent(path);root ||=dir(path)
 await add({...file,path,name:base(path),text:file.text.replaceAll('\r\n','\n')},i)
}
async function save(d=active(),as=false){
 if(!d||d.special)return false
 let path=(!d.path||as)?await pick('save',d.name):d.path
 if(!path)return false
 if(all().some(x=>x!==d&&x.path===path))throw Error('文件已在其他标签中打开')
 const text=d.text
 await api('save',{path,backup:d.encoding==='GB18030',text:(d.bom?'\uFEFF':'')+(d.crlf?text.replaceAll('\n','\r\n'):text)})
 let changed=ext(d.name)!==ext(path);d.path=path;d.name=base(path);d.dirty=d.text!==text;d.encoding='UTF-8';root ||=dir(path)
 if(changed){let k=sets.findIndex(g=>g.active===d);if(k>=0)release(k);d.state=null;if(k>=0)await display(k,d)}
 recent(path);tabUI();renderSide(side);return !d.dirty
}
async function discard(d){
 if(!d?.dirty)return true
 let r=await ask('保存更改？',null,d.name+' 有未保存的修改。',[['save','保存'],['skip','不保存'],['cancel','取消']])
 return r==='skip'||r==='save'&&await save(d)
}
async function closeDoc(d=active()){
 if(!d||!await discard(d))return
 const i=sets.findIndex(g=>g.docs.includes(d)),g=sets[i],idx=g.docs.indexOf(d)
 g.docs.splice(idx,1)
 if(g.active===d){if(i&&!g.docs.length)g.empty=false;await display(i,g.docs[idx]||g.docs.at(-1)||null)}
 normalize();tabUI();renderSide(side)
}
function normalize(){
 if(!sets[1].docs.length&&!sets[1].empty)focus(0)
 if(!sets[0].docs.length&&sets[1].docs.length&&!sets[0].empty){
  release(1);const d=sets[1].active;sets[0].docs=sets[1].docs;sets[1]={docs:[],view:null,active:null};display(0,d)
 }
}
async function moveDoc(d,to,idx){
 if(!d)return
 let from=sets.findIndex(g=>g.docs.includes(d)),g=sets[from]
 if(from===to){g.docs.splice(g.docs.indexOf(d),1);g.docs.splice(idx??g.docs.length,0,d);tabUI();return}
 g.docs.splice(g.docs.indexOf(d),1)
 if(g.active===d)await display(from,g.docs.at(-1)||null,false)
 sets[to].docs.splice(idx??sets[to].docs.length,0,d);sets[to].empty=false
 if(from===1&&!g.docs.length)g.empty=false
 await display(to,d);tabUI()
}
function split(down=false){
 vertical=down
 if(sets[1].docs.length||sets[1].empty){
   if(sets[1].docs.length){release(1);sets[0].docs.push(...sets[1].docs);sets[1].docs=[]}
   sets[1].empty=false;display(1,null,false);focus(0);tabUI();return
 }
 sets[1].empty=true
 if(sets[0].docs.length>1&&active())moveDoc(active(),1)
 else display(1,null)
}
for(let el of $$('section[data-group]')){
 let i=+el.dataset.group
 el.addEventListener('pointerdown',()=>focus(i),true)
 el.onclick=e=>{
  if(e.target.closest('[data-collapse]')){sets[1].empty=false;normalize();return tabUI()}
  let tab=e.target.closest('[data-tab]');if(!tab)return
  let d=all().find(x=>x.id===+tab.dataset.tab)
  if(e.target.closest('[data-close]'))closeDoc(d);else if(d!==sets[i].active)display(i,d)
 }
 el.oncontextmenu=e=>{let t=e.target.closest('[data-tab]');if(t){e.preventDefault();popup(['save','move','copyPath','close'],e.clientX,e.clientY,{doc:all().find(x=>x.id===+t.dataset.tab)})}}
 el.ondragstart=e=>{let t=e.target.closest('[data-tab]');if(t)e.dataTransfer.setData('app/tab',t.dataset.tab)}
 el.ondragover=e=>{if(!e.dataTransfer.types.some(t=>['app/tab','app/file'].includes(t)))return;e.preventDefault();el.classList.add('drop')}
 el.ondragleave=e=>{if(!el.contains(e.relatedTarget))el.classList.remove('drop')}
 el.ondrop=async e=>{
  el.classList.remove('drop');let id=+e.dataTransfer.getData('app/tab'),path=e.dataTransfer.getData('app/file')
  if(!id&&!path)return;e.preventDefault()
  let tab=e.target.closest('[data-tab]');let idx=tab?sets[i].docs.findIndex(x=>x.id===+tab.dataset.tab):undefined
  if(path&&!all().find(x=>x.path===path))return open(path,i)
  await moveDoc(all().find(x=>id?x.id===id:x.path===path),i,idx)
 }
}

function welcome(node,i){
 if(i||sets[1].docs.length){
  node.innerHTML=`<div class="emptyGroup">${ic('Columns2',42)}<h3>拖动标签到这里</h3><p>也可以打开另一份文件，独立编辑</p><div>${btn('open',true,'soft')} ${btn('new',true,'soft')}</div></div>`;return
 }
 node.innerHTML=`<div class="welcome scroller"><div class="homeContent">
 <div class="hero"><div class="heroArt"><svg viewBox="0 0 460 212" fill="none"><defs><linearGradient id="plane" x2="1" y2=".9"><stop stop-color="#6acaff" stop-opacity=".34"/><stop offset="1" stop-color="#2953fd" stop-opacity=".04"/></linearGradient><linearGradient id="stroke"><stop stop-color="#88e7ff"/><stop offset="1" stop-color="#3c60ef"/></linearGradient></defs>
 ${Array.from({length:5},(_,i)=>`<path transform="translate(${i*19} ${i*-8})" d="M89 136 Q74 126 93 115L217 48Q231 40 246 49L350 105Q365 114 346 125L219 193Q207 199 193 192Z" fill="url(#plane)" stroke="url(#stroke)" opacity="${.16+i*.14}"/>`).join('')}
 <path stroke="#7ddfff" opacity=".63" d="M5 121 137 51Q148 45 160 51L219 84 M292 143l61 33q11 6 21 0l80-44" stroke-dasharray="4 6"/><g fill="#8ee6ff"><circle cx="147" cy="48" r="3"/><circle cx="374" cy="176" r="3"/><circle cx="122" cy="159" r="3"/></g></svg><img src="/mark.svg"></div>
 <div class="heroText"><div class="eyebrow">SUPER DEV <span>0.3</span></div><h1>编辑进化</h1><p>从一行代码，到一个完整的项目。</p></div></div>
 <div class="startCards">${[['new','FilePlus2','新建文件','C++ · Python · Web'],['folder','FolderOpen','打开文件夹','浏览本地工作区'],['project','Layers','创建项目','从 Dev-C++ 模板开始']].map(([id,icon,title,hint],n)=>`<button class="startCard tint${n}" data-act="${id}"><span>${ic(icon,23)}</span><div><b>${title}</b><small>${hint}</small></div>${ic('ChevronRight',16)}</button>`).join('')}</div>
 <div class="homeCols"><div><h3>${ic('History',19)}最近打开 <div class="grow"></div>${p.recent.length?'<button id="forget">清空</button>':''}</h3>
 ${p.recent.length?p.recent.slice(0,6).map(path=>`<button class="recent" data-path="${esc(path)}">${fileIcon(path)}<div><b>${esc(base(path))}</b><small>${esc(dir(path))}</small></div>${ic('ArrowUpRight',15)}</button>`).join(''):`<div class="noRecent">${ic('FolderOpen',31)}<span>打开文件后，可以在这里继续工作</span>${btn('open',true,'soft')}</div>`}
 </div><div><h3>${ic('Compass',18)}开始探索</h3>${[['tools','Boxes','配置开发环境','管理编译器和开发工具'],['defaults','CodeXml','自定义默认源','预览并编辑初始代码'],['extensions','Blocks','导入扩展','VSIX 主题与代码片段'],['setup','BookOpen','功能引导','重新查看入门指南']].map(([id,icon,title,hint])=>`<button class="recent" data-act="${id}">${ic(icon,20)}<div><b>${title}</b><small>${hint}</small></div>${ic('ChevronRight',15)}</button>`).join('')}</div></div>
 </div></div>`
 if($('#forget',node))$('#forget',node).onclick=()=>{p.recent=[];persist();welcome(node,i)}
 $$('[data-path]',node).forEach(b=>b.onclick=()=>open(b.dataset.path))
}
function setup(index=0){
 const steps=[['Palette','选择你的工作空间','主题、文字与代码配色可以随时在设置中调整。'],['Boxes','连接开发工具','Super Dev 不内置编译器。选择本机工具链，或在工具中心从官方源下载。'],['Command','准备开始','常用操作就在菜单下方。按 Ctrl + Shift + P 可搜索更多命令。']]
 let [icon,title,hint]=steps[index]
 let dialogEl=dialog('初次使用',icon,`<div class="intro"><div class="stepdots">${steps.map((_,i)=>`<button data-step="${i}" class="${i<=index?'filled':''}"></button>`).join('')}</div><h1>${title}</h1><p>${hint}</p>
 ${index===0?themeCards():index===1?`<div class="field"><b>默认 C++ 编译器</b><select id="firstCompiler">${opt(p.compilers,p.compiler)}<option value="">暂不配置</option></select></div><div class="firstTools"><button id="browse" class="soft">${ic('FolderOpen')}手动选择</button>${btn('tools',true,'soft')}</div>`:`<div class="guide">${['new','open','go','split','shell','settings'].map(k=>`<div>${ic(actions[k][0],21)}${actions[k][1]} <kbd>${esc(shortcut(k))}</kbd></div>`).join('')}</div>`}
 <div class="end"><button id="skip">跳过引导</button><div class="grow"></div>${index?`<button data-step="${index-1}">上一步</button>`:''}<button class="primary" id="next">${index===2?'进入工作区':'下一步'} ${ic('ArrowRight')}</button></div></div>`,'wizard')
 $$('[data-step]',dialogEl).forEach(b=>b.onclick=()=>setup(+b.dataset.step))
 bindThemes(dialogEl)
 if(index===1){
  $('#firstCompiler').onchange=e=>{p.compiler=e.target.value;compilers()}
  $('#browse').onclick=async()=>{const path=await pick();if(path){p.compilers=[...new Set([...p.compilers,path])];p.compiler=path;compilers();setup(1)}}
 }
 const finish=()=>{p.guided=true;persist();dismiss()}
 $('#skip').onclick=finish;$('[data-dismiss]').onclick=finish
 $('#next').onclick=()=>index===2?finish():setup(index+1)
}
function themeCards(){
 return `<div class="themeCards">${[...Object.entries(palettes),...p.extensions.flatMap(x=>(x.themes||[]).map(t=>[t.name,t.colors]))].map(([name,c])=>`<button class="scheme ${p.theme===name?'chosen':''}" data-theme="${esc(name)}"><div style="background:${c[0]}"><div style="background:${c[1]}"><span style="background:${c[7]}"></span></div><div>${[50,76,58,84,41].map((w,i)=>`<i style="width:${w}%;background:${c[8+i]}"></i>`).join('')}</div></div><span>${esc(name)} ${ic('CheckCircle2',15)}</span></button>`).join('')}</div>`
}
function bindThemes(el){
 $$('[data-theme]',el).forEach(b=>b.onclick=()=>{p.theme=b.dataset.theme;theme();persist();$$('[data-theme]',el).forEach(x=>x.classList.toggle('chosen',x===b))})
}
function field(key,name,hint,type='text',items=[]){
 return `<label class="field"><span><b>${name}</b><small>${hint}</small></span>${type==='select'?`<select data-key="${key}">${opt(items,p[key])}</select>`:type==='check'?`<input data-key="${key}" type="checkbox" ${p[key]?'checked':''}>`:`<div class="inputbox"><input data-key="${key}" value="${esc(p[key])}" type="${type==='number'?'number':'text'}" step="${key==='line'?'.1':'1'}">${type==='path'?`<button data-browse="${key}">${ic('FolderOpen')}</button>`:''}</div>`}</label>`
}
async function settings(page='look',lang=p.defaultLang){
 const pages={look:['Palette','外观与字体','选择主题并实时预览编辑器。'],editing:['SlidersHorizontal','编辑习惯','设置缩进、自动换行和文件编码。'],defaults:['NotebookPen','默认源','新文件会使用这里的代码。修改会自动保存到本机。'],compiler:['Hammer','编译与调试','项目中的独立编译选项可能覆盖全局参数。'],runtime:['Terminal','运行环境','可使用程序名或可执行文件的绝对路径。'],keys:['Keyboard','键盘快捷键','点选快捷键并按下新的组合键。'],layout:['PanelLeft','布局与存储','配置保存在程序的 config 目录。']}
 let [icon,name,help]=pages[page]
 const el=dialog('设置','Settings',`<div class="pref"><div class="prefnav">${Object.entries(pages).map(([k,[ico,t]])=>`<button data-page="${k}" class="${page===k?'active':''}">${ic(ico,19)}${t}</button>`).join('')}</div><div class="prefbody scroller"><h2>${ic(icon,23)}${name}</h2><p>${help}</p><div id="fields"></div></div></div>`,'settings')
 $$('[data-page]').forEach(b=>b.onclick=()=>settings(b.dataset.page))
 let fields=$('#fields')
 if(page==='look')fields.innerHTML=themeCards()+field('font','代码字体','首选等宽字体，多个字体用逗号分隔。')+field('size','字号','10 – 36 像素，也可以 Ctrl + 滚轮缩放。','number')+field('line','行高','建议 1.5 – 2.0 倍字号。','number')+'<div class="mini"></div>'
 if(page==='editing')fields.innerHTML=field('tab','缩进宽度','以空格数量为单位。','number')+field('wrap','自动换行','长行在编辑器边缘折行。','check')+field('migrate','自动转换 Dev 项目','打开时备份旧编码源码，并转为 UTF-8。','check')+field('codec','原始编码','选择旧项目使用的编码。','select',['GB18030','Big5','Shift_JIS','Windows-1252','System'])
 if(page==='defaults')fields.innerHTML=field('defaultLang','新建文件默认语言','Ctrl+N 根据这里的选择创建。','select',Object.keys(p.templates))+`<div class="switch">${Object.keys(p.templates).map(k=>`<button data-lang="${k}" class="${lang===k?'active':''}">${k.toUpperCase()}</button>`).join('')}</div><div class="mini tall"></div><div class="end"><button id="resetSource">${ic('RotateCw')}恢复此语言的默认源</button></div>`
 if(page==='compiler')fields.innerHTML=field('compiler','C++ 编译器','选择 g++ 或 clang++。','path')+field('std','C++ 标准','GCC 和 Clang 的 -std 参数。','select',standards)+field('cstd','C 标准','独立于 C++ 的语言设置。','select',['gnu99','gnu11','gnu17','gnu23','c11','c17','c23'])+field('flags','C++ 编译参数','例如 -Wall -O2')+field('cflags','C 编译参数','附加到 C 编译命令末尾。')+field('link','链接参数','例如 -lws2_32')+field('gdb','调试器','GDB 可执行路径。','path')+field('format','格式化工具','使用 clang-format。','path')
 if(page==='runtime')fields.innerHTML=['python','node','git','cmake','shell'].map((k,i)=>field(k,['Python','Node.js','Git','CMake','Shell'][i],['运行 .py 文件的解释器。','执行 JavaScript 文件。','提供项目历史、差异和暂存。','CMake 工程配置和构建。','内置终端默认启动的程序。'][i],'path')).join('')+field('termSize','终端字号','设置字符大小。','number')
 if(page==='keys'){
  fields.innerHTML=Object.entries(actions).filter(([,v])=>v[2]).map(([k,[icon,t]])=>`<label class="field"><b>${ic(icon)} ${t}</b><input readonly data-shortcut="${k}" value="${esc(shortcut(k))}"></label>`).join('')+'<button id="restore">恢复默认</button>'
  $$('[data-shortcut]').forEach(b=>b.onkeydown=e=>{e.preventDefault();if(['Shift','Control','Alt','Meta','Escape'].includes(e.key))return;const key=(e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+(e.key.length===1?e.key.toUpperCase():e.key);if(Object.keys(actions).some(k=>shortcut(k)===key))return toast('快捷键已被使用',true);p.keys??={};p.keys[b.dataset.shortcut]=key;b.value=key;persist()})
  $('#restore').onclick=()=>{p.keys={};persist();settings(page)}
 }
 if(page==='layout')fields.innerHTML=field('sideWidth','侧栏宽度','也可拖动侧栏边缘调整。','number')+field('bottomHeight','面板高度','终端、样例测试和输出共用。','number')+`<button class="soft" id="config">${ic('FolderOpen')}打开配置目录</button> ${btn('setup',true,'soft')}`
 if($('#config'))$('#config').onclick=()=>api('reveal',{path:ctx.home+'/config'})
 bindThemes(el)
 $$('[data-lang]').forEach(b=>b.onclick=()=>settings(page,b.dataset.lang))
 if($('#resetSource'))$('#resetSource').onclick=()=>{p.templates[lang]=defaults.templates[lang];persist();settings(page,lang)}
 $$('[data-key]').forEach(b=>b.onchange=()=>{
  let k=b.dataset.key,v=b.type==='checkbox'?b.checked:b.value
  let range={size:[10,36],termSize:[10,32],tab:[1,12],line:[1.2,2.8],sideWidth:[195,620],bottomHeight:[130,660]}[k]
  if(range){v=Math.max(range[0],Math.min(range[1],+v));if(k!=='line')v=Math.round(v);b.value=v}
  p[k]=v;if(k==='compiler'&&v&&!p.compilers.includes(v))p.compilers.push(v)
  persist();theme();compilers();sets.forEach(g=>g.view?.configure());settingsView?.configure()
  for(let t of Object.values(terms)){t.term.options.fontSize=p.termSize;t.fit.fit()}
 })
 $$('[data-browse]').forEach(b=>b.onclick=async e=>{e.preventDefault();let path=await pick();if(path){let input=$(`[data-key="${b.dataset.browse}"]`);input.value=path;input.onchange()}})
 if($('.mini')){
  const {create}=await code()
  if(!el.isConnected)return
  const doc={name:'source.'+(page==='look'?'cpp':lang),text:page==='look'?defaults.templates.cpp:p.templates[lang]}
  settingsView=create($('.mini'),doc,p,d=>{if(page==='defaults'){p.templates[lang]=d.text;persist()}})
 }
}


function clickableFiles(node){
 $$('[data-file]',node).forEach(b=>{
  const path=b.dataset.file
  b.draggable=true;b.ondragstart=e=>e.dataTransfer.setData('app/file',path)
  b.onclick=async()=>{await open(path);if(b.dataset.line)view()?.go(+b.dataset.line)}
  b.oncontextmenu=e=>{e.preventDefault();popup(['open','move','rename','copyPath','reveal',...(proj?.units.includes(path)?['remove']:[])],e.clientX,e.clientY,{path})}
 })
}
const fileRow=(path,level=0,name=base(path))=>`<button data-file="${esc(path)}" class="treeRow ${active()?.path===path?'current':''}" style="padding-left:${8+level*14}px" title="${esc(path)}">${fileIcon(path)}<span>${esc(name)}</span></button>`
async function listFolder(parent,path,level=0){
 let items=await api('list',{path})
 items.sort((a,b)=>Number(b.dir)-Number(a.dir)||a.name.localeCompare(b.name))
 parent.innerHTML=items.map(f=>f.dir?`<div><button class="treeRow" style="padding-left:${6+level*14}px" data-dir="${esc(f.path)}">${ic('ChevronRight',13)}${ic('Folder',16,'folder')}<span>${esc(f.name)}</span></button><div></div></div>`:fileRow(f.path,level)).join('')
 clickableFiles(parent)
 $$('[data-dir]',parent).forEach(b=>{
  const path=b.dataset.dir
  function expand(){b.classList.add('expanded');listFolder(b.nextElementSibling,path,level+1)}
  if(opened.has(path))expand()
  b.onclick=()=>{if(opened.delete(path)){b.classList.remove('expanded');b.nextElementSibling.replaceChildren()}else{opened.add(path);expand()}}
  b.oncontextmenu=e=>{e.preventDefault();popup(['new','copyPath','reveal'],e.clientX,e.clientY,{folder:path,path})}
 })
}
async function renderSide(which=side){
 side=which
 $$('.nav').forEach(b=>b.classList.toggle('active',b.dataset.act===side))
 const explorer=side==='explorer'
 $('#side').innerHTML=`<div class="sideHead">${actions[side][1]}<div class="grow"></div>${explorer?btn('new')+btn('folder')+(proj?btn('props'):''):''}${btn('refresh')}</div><div class="sideBody scroller"></div>`
 const body=$('.sideBody')
 if(explorer){
  body.innerHTML=`${all().length?`<details open><summary>已打开  ·  ${all().length}</summary>${all().map(d=>`<button class="treeRow ${active()===d?'current':''}" data-doc="${d.id}">${d.special?ic(d.icon):fileIcon(d.name)}<span>${esc(d.name)}</span>${d.dirty?ic('Circle',9,'dirty'):''}</button>`).join('')}</details>`:''}
  ${proj?`<details open><summary>${esc(proj.name)}  ·  DEV</summary>${proj.units.map((f,i)=>fileRow(f,0,[proj.fields['unit'+(i+1)+'/folder'],base(f)].filter(Boolean).join(' / '))).join('')}<button data-act="add" class="treeRow">${ic('Plus')}添加项目文件</button></details>`:''}
  ${root?`<details ${proj?'':'open'}><summary>${esc(base(root))}</summary><div id="folderTree"></div></details>`:`<div class="emptySide">${ic('FolderTree',34)}<b>还没有打开文件夹</b><p>打开目录或 .dev 项目，在此浏览文件和项目结构。</p>${btn('folder',true,'primary')}${btn('open',true,'soft')}</div>`}`
  $$('[data-doc]',body).forEach(b=>b.onclick=()=>{let d=all().find(x=>x.id===+b.dataset.doc);if(d)display(sets.findIndex(g=>g.docs.includes(d)),d)})
  clickableFiles(body)
  if(root)await listFolder($('#folderTree',body),root)
 }else if(side==='git')await gitPanel(body)
 else if(side==='outline'||side==='search'){
  body.innerHTML=`<input id="query" placeholder="${side==='outline'?'筛选符号':'输入关键词，回车搜索'}"><div id="hits"></div>`
  const hits=$('#hits',body),q=$('#query',body)
  const query=async()=>{
   hits.replaceChildren()
   const files=await sources(side==='search')
   let n=0
   for(const file of files){
    const rows=file.text.split('\n')
    for(let i=0;i<rows.length;i++){
     const row=rows[i].trim()
     if(!row.toLowerCase().includes(q.value.toLowerCase())||side==='outline'&&!/^(class |struct |(?:async )?def |function |(?:[\w:<>]+\s+)+\w+\s*\()/.test(row))continue
     const b=document.createElement('button');b.className='treeRow';b.title=file.name+':'+(i+1)+' '+row
     b.innerHTML=ic('Braces',15)+`<span>${esc(row)}</span><small>${i+1}</small>`
     b.onclick=async()=>{await focusSource(file);view()?.go(i+1)}
     hits.append(b);if(++n>=500)return
    }
   }
   if(!n)hits.innerHTML='<div class="emptySide">没有匹配项</div>'
  }
  q.onkeydown=e=>{if(e.key==='Enter'&&q.value)query()}
  if(side==='outline'){q.oninput=query;query()}else q.focus()
 }else if(side==='debug'){
  body.innerHTML=`<div class="row">${['debug','continue','step','into','out','stop'].map(k=>btn(k)).join('')}</div><h4>断点</h4><div class="breaklist"></div><h4>局部变量</h4><div id="locals"></div><h4>监视表达式</h4><input id="watch" placeholder="输入表达式后回车"><div id="values"></div>`
  for(let d of all())for(let n of d.points){
   const b=document.createElement('button');b.className='treeRow';b.innerHTML=ic('Circle',12,'red')+esc(d.name)+':'+n
   b.onclick=async()=>{await focusSource(d);view().go(n)}
   $('.breaklist',body).append(b)
  }
  $('#watch',body).onkeydown=e=>{if(e.key==='Enter'){sendTerm('run','display '+e.target.value+'\r');e.target.value=''}}
 }else if(side==='extensions'){
  body.innerHTML=`<button class="primary" id="vsix">${ic('PackageOpen')}导入 VSIX</button><p>支持 VS Code 扩展中的配色和代码片段。不会执行扩展脚本。</p><input hidden type="file" accept=".vsix,.zip" id="localVsix"><h4>已安装</h4>${p.extensions.map((x,i)=>`<div class="extCard">${ic('Blocks')}<b>${esc(x.name)}</b><button data-del="${i}">${ic('Trash2',15)}</button><small>${x.snippets.length} 个片段 · ${x.themes.length} 个主题</small></div>`).join('')}`
  $('#vsix').onclick=()=>$('#localVsix').click()
  $('#localVsix').onchange=async e=>{let x=await (await import('./extensions')).load(e.target.files[0]);p.extensions=p.extensions.filter(y=>y.name!==x.name);p.extensions.push(x);persist();renderSide();toast('已导入 '+x.name)}
  $$('[data-del]',body).forEach(b=>b.onclick=()=>{p.extensions.splice(+b.dataset.del,1);persist();theme();renderSide()})
 }
}
async function sources(scan=false){
 const docs=all().filter(d=>!d.special)
 const paths=new Set(proj?.units||[])
 if(scan&&root&&!proj){
  const dirs=[root];let count=0
  while(dirs.length&&count++<80&&paths.size<400){
   for(let e of await api('list',{path:dirs.shift()})){
    if(e.dir&&!/^(\.|node_modules|target|build|dist)/.test(e.name))dirs.push(e.path)
    else if(!e.dir&&/\.(c|h|cpp|py|ts|js|hpp|cxx|html|css|json|rc|md)$/i.test(e.name))paths.add(e.path)
   }
  }
 }
 for(let path of paths)if(!docs.some(d=>d.path===path)){
   try{docs.push({path,name:base(path),text:(await read(path)).text})}catch{}
 }
 return docs
}
async function focusSource(d){if(d.id)await display(sets.findIndex(g=>g.docs.includes(d)),d);else await open(d.path)}
async function navigate(impl){
 let v=view();if(!v)return
 let pos=v.state.selection.main.head,w=v.state.wordAt(pos);if(!w)return
 let name=v.state.sliceDoc(w.from,w.to).replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')
 let found=[]
 for(let d of await sources())d.text.split('\n').forEach((line,i)=>{
  if(new RegExp('^\\s*(?!return\\b)(?:[\\w:<>,*&]+\\s+)+(?:\\w+::)*'+name+'\\b').test(line))found.push({d,i,body:!line.trim().endsWith(';')})
 })
 let hit=found.find(x=>x.body===impl)||found[0]
 if(!hit)return toast('没有找到定义')
 await focusSource(hit.d);view()?.go(hit.i+1)
}
async function hint(){
 $('#hint')?.remove()
 let v=view();if(!v)return
 const n=v.state.selection.main.head,word=v.state.sliceDoc(Math.max(0,n-100),n).match(/(\w+)\s*\($/)?.[1]
 if(!word)return
 let pos=v.coordsAtPos(n);if(!pos)return
 let rows=(await sources()).flatMap(d=>d.text.split('\n')).filter(l=>new RegExp('^\\s*(?:[\\w:<>,*&]+\\s+)+'+word+'\\s*\\(').test(l)).map(x=>x.split('{')[0])
 let builtin={sort:'std::sort(RandomIt first, RandomIt last, Compare comp = {})',printf:'int printf(const char *format, ...)',print:'print(*objects, sep=" ", end="\\n")',max:'const T& max(const T& a, const T& b)',push_back:'void push_back(const T& value)'}
 let text=rows[0]||builtin[word];if(!text||view()!==v)return
 let el=document.createElement('div');el.id='hint';el.textContent=text;el.style.left=Math.min(pos.left,innerWidth-540)+'px';el.style.top=(pos.top-48)+'px';document.body.append(el);setTimeout(()=>el.remove(),5500)
}
async function git(...args){
 let r=await exec(p.git,['-c','core.quotepath=false','--no-pager',...args])
 if(r.code)throw Error(r.error||r.out)
 return r.out
}
async function gitPanel(body){
 if(!root){body.innerHTML=`<div class="emptySide">${ic('FolderGit2',36)}请先打开工作目录${btn('folder',true,'primary')}</div>`;return}
 let status
 try{status=await git('status','-sb','--untracked-files=normal')}catch(e){body.innerHTML=`<p>${esc(e.message)}</p>${btn('init',true,'soft')}`;return}
 let [head,...rows]=status.trimEnd().split(/\r?\n/)
 if(!body.isConnected)return
 $('#branch').textContent=head.slice(3).split('...')[0]
 body.innerHTML=`<div class="gitBranch">${ic('GitBranch',18)}${esc($('#branch').textContent)}</div><input id="message" placeholder="提交说明"><button class="primary" data-act="commit">${ic('Check')}提交已暂存更改</button>
 <details open><summary>文件变更 · ${rows.length}</summary><div id="status"></div></details><details open><summary>提交历史</summary><div id="history"></div></details>`
 for(let row of rows){
   let file=row.slice(3).split(' -> ').pop().replace(/^"|"$/g,''),staged=![' ','?'].includes(row[0])
   let b=document.createElement('button');b.className='treeRow';b.innerHTML=fileIcon(file)+`<span>${esc(base(file))}</span><small class="status${esc(row.trim()[0])}">${esc(row.slice(0,2))}</small>`;b.title=file
   b.onclick=()=>open(root+'/'+file)
   b.oncontextmenu=e=>{e.preventDefault();popup(['changes',...(staged?['unstage']:[]),...(row[1]!==' '?['stage']:[])],e.clientX,e.clientY,{file,staged})}
   $('#status',body).append(b)
 }
 let text=await git('log','--all','--topo-order','-100','--date=short','--format=%H%x09%P%x09%s%x09%an%x09%ad')
 const data=graph(text.trim().split(/\r?\n/).filter(Boolean).map(x=>x.split('\t')))
 const width=16+Math.max(1,...data.map(v=>v.before.length))*12,x=i=>10+i*12
 for(let [i,{lane,before,edges,hash,data:[msg,name,date]}] of data.entries()){
   let b=document.createElement('button');b.className='commit'
   const lines=edges.map(([a,j])=>`<path d="M${x(a)} 25 C${x(a)} 43 ${x(j)} 37 ${x(j)} 52" stroke="${colors[(a===lane?j:a)%6]}" />`).join('')
   b.innerHTML=`<svg width="${width}" height="52" fill="none" stroke-width="2">${before.map((v,j)=>`<path d="M${x(j)} 0 V25" stroke="${colors[j%6]}"/>`).join('')}${lines}<circle cx="${x(lane)}" cy="25" r="4.5" stroke="${colors[lane%6]}" fill="${i?'var(--panel)':colors[lane%6]}"/></svg><div><b>${esc(msg)}</b><small>${esc(hash.slice(0,7)+' · '+name+' · '+date)}</small></div>`
   b.title=msg;b.onclick=async()=>log(await git('show','--stat','--patch',hash))
   $('#history',body)?.append(b)
 }
}

