import './style.css'
import { buildProject, detectWorkspace, solutionInfo, runKind, isCl, msvcArgs } from './workspace'
import { configureAI, requestAI, complete } from './ai'
import { profiles, terminalPlan } from './terminalProfile'
import { version } from '../package.json'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { ic, esc, base, dir, ext, fileIcon } from './icons'
import { actions, groups, defaults, palettes, themes, standards, graph, colors } from './model'
const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)]
const native = isTauri()
const api = async (op, a = {}) => {
  if (native) return invoke('dispatch', { op, a })
  if (op === 'init')
    return { home: '', tools: [], args: [], prefs: JSON.parse(localStorage.getItem('studio') || '{}') }
  if (op === 'prefs') return localStorage.setItem('studio', JSON.stringify(a))
  if (op === 'list') return []
  throw Error('本地文件与工具链需要在 Super Dev 桌面端使用')
}
const ctx = await api('init')
const dataRoot = ctx.dataRoot || ctx.home
const p = Object.assign(structuredClone(defaults), ctx.prefs)
p.endpoint ||= ctx.endpoint || 'https://api.openai.com/v1/chat/completions'
p.model ||= ctx.model || 'gpt-4.1-mini'
p.terminalProfile ||=
  { 'cmd.exe': 'CMD', 'powershell.exe': 'PowerShell', 'pwsh.exe': 'PowerShell 7' }[p.shell] || '自定义'
p.shellArgs ||= '[]'
p.templates = { ...defaults.templates, ...p.templates }
function detect() {
  const find = (re) => ctx.tools.find((t) => re.test(base(t)))
  p.compilers = [
    ...new Set([
      ...(p.compilers || []),
      ...ctx.tools.filter((t) => /^(g\+\+|clang\+\+|cl)(\.exe)?$/i.test(base(t))),
    ]),
  ]
  p.compiler ||= p.compilers[0] || ''
  p.python ||= find(/^python3?(\.exe)?$/i) || 'python'
  p.node ||= find(/^node(\.exe)?$/i) || 'node'
  p.git ||= find(/^git(\.exe)?$/i) || 'git'
  p.format ||= find(/^clang-format(\.exe)?$/i) || 'clang-format'
  p.cmake ||= find(/^cmake(\.exe)?$/i) || 'cmake'
  p.msbuild ||= find(/^msbuild(\.exe)?$/i) || 'MSBuild.exe'
  p.make ||=
    find(/^(mingw32-make|make)(\.exe)?$/i) ||
    (navigator.userAgent.includes('Windows') ? 'mingw32-make' : 'make')
  p.gdb ||= find(/^gdb(\.exe)?$/i) || 'gdb'
  p.clangd ||= find(/^clangd(\.exe)?$/i) || 'clangd'
}
detect()
let saving = Promise.resolve()
const persist = () => (saving = saving.catch(() => {}).then(() => api('prefs', p)))
const btn = (id, text = false, cls = '') => {
  const [icon, name] = actions[id]
  return `<button class="${cls}" data-act="${id}" title="${name} ${esc(shortcut(id))}" aria-label="${name}">${ic(icon, cls.includes('nav') ? 22 : 18)}${text ? name : ''}</button>`
}
const opt = (list, selected, fn = (x) => x) =>
  list
    .map((x) => `<option value="${esc(x)}" ${selected === x ? 'selected' : ''}>${esc(fn(x))}</option>`)
    .join('')
const toolName = (x) =>
  isCl(x)
    ? 'MSVC · ' + (x.match(/MSVC[\\/]([\d.]+)/i)?.[1] || 'cl.exe')
    : x
      ? base(dir(dir(x))) + ' · ' + base(x).replace(/\.exe$/i, '')
      : '选择编译器'
const pick = (kind = 'file', name = '', path = root) => api('pick', { kind, name, path })
const read = (path) => api('read', { path })
const exec = (tool, args, cwd = root, input = '', bin = dir(p.compiler)) =>
  api('exec', { tool, args, cwd, input, bin })
let toastTimer
function toast(msg, error = false) {
  const el = $('#toast')
  if (!el) return
  el.innerHTML = ic(error ? 'TriangleAlert' : 'CheckCircle2', 18) + `<span>${esc(msg?.message || msg)}</span>`
  el.className = 'visible ' + (error ? 'error' : '')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.className = ''), error ? 8000 : 3300)
}
window.onunhandledrejection = (e) => {
  toast(e.reason, true)
  console.error(e.reason)
}
function theme() {
  let palette =
    palettes[p.theme] ||
    p.extensions.flatMap((x) => x.themes || []).find((x) => x.name === p.theme)?.colors ||
    palettes['深海蓝']
  const s = document.documentElement.style
  themes.forEach((k, i) => s.setProperty('--' + k, palette[i]))
  s.setProperty('--font', p.font)
  s.setProperty('--size', p.size + 'px')
  s.setProperty('--line', p.line)
  document.body.classList.toggle('controlsLeft', p.controls === '左上角')
  document.body.classList.toggle('light', parseInt(palette[0].slice(1, 3), 16) > 155)
  s.setProperty('--side', p.sideWidth + 'px')
  s.setProperty('--bottom', p.bottomHeight + 'px')
}
p.sideWidth ||= 265
p.bottomHeight ||= 255
theme()
let root = '',
  proj = null,
  workspace = null,
  side = 'explorer',
  current = 0,
  vertical = false,
  serial = 0,
  opened = new Set(),
  context = {},
  currentPanel = 'run',
  settingsView = null
const sets = [
  { docs: [], active: null, view: null },
  { docs: [], active: null, view: null },
]
const all = () => sets.flatMap((g) => g.docs)
const active = () => sets[current].active
const view = () => sets[current].view
const code = () => import('./editor')
const shortcut = (k) => p.keys?.[k] || actions[k]?.[2] || ''
const toolRow = [
  ['new', 'open', 'folder', 'save', 'saveAll'],
  ['undo', 'redo', 'cut', 'copy', 'paste'],
  ['find', 'replace', 'format'],
  ['build', 'debug', 'step', 'point'],
  ['shell', 'preview'],
]
$('#app').innerHTML = `<header>
 <div class="menurow" data-tauri-drag-region><img data-tauri-drag-region src="/mark.svg" width="25"><b data-tauri-drag-region>Super Dev</b>
 ${Object.entries(groups)
   .map(([id, [name]]) => `<button data-menu="${id}">${name}</button>`)
   .join('')}
 <div class="grow drag" data-tauri-drag-region></div><button class="command" data-act="palette">${ic('Search', 15)}<span>搜索命令</span><kbd>Ctrl ⇧ P</kbd></button>
 ${btn('sidebar')}${btn('panel')}${btn('settings')}
 <div class="windowButtons"><button id="winMin" aria-label="最小化" title="最小化">${ic('Minus', 16)}</button><button id="winMax" aria-label="最大化" title="最大化">${ic('Square', 13)}</button><button id="winClose" aria-label="关闭窗口" title="关闭窗口">${ic('X', 17)}</button></div></div>
 <div class="toolrow">${toolRow.map((group) => `<div class="toolgroup">${group.map((id) => btn(id)).join('')}</div>`).join('')}<div class="grow"></div>
 <select id="compiler" aria-label="编译器"></select><select id="std" aria-label="语言标准">${opt(standards, p.std)}</select>
 <button class="primary mainRun" data-act="go">${ic('Play', 16)}<span>编译运行</span><kbd>F11</kbd></button>${btn('stop')}</div>
</header>
<main><nav>${['explorer', 'search', 'git', 'debug', 'outline', 'extensions', 'tools', 'luogu'].map((k) => btn(k, false, 'nav')).join('')}<div class="grow"></div>${btn('welcome', false, 'nav')}${btn('settings', false, 'nav')}</nav>
 <aside><div id="side"></div><div class="sash" id="sideHandle"></div></aside>
 <div id="studio"><div id="groups">${sets.map((g, i) => `<section data-group="${i}"><div class="tabrow"><div class="tabs"></div>${btn('split')}${btn('vertical')}</div><div class="surface"></div></section>`).join('<div class="sash" id="splitHandle"></div>')}</div>
 <div id="bottom" hidden><div class="sash" id="bottomHandle"></div><div class="panelbar">${[
   ['run', 'Play', '运行'],
   ['shell', 'SquareTerminal', '终端'],
   ['problems', 'TriangleAlert', '问题'],
   ['sample', 'TestTube2', '样例测试'],
   ['log', 'ScrollText', '输出'],
 ]
   .map(([k, i, t]) => `<button data-panel="${k}">${ic(i, 15)}${t}</button>`)
   .join(
     '',
   )}<div class="grow"></div><button id="clear" title="清屏">${ic('Trash2')}</button><button id="maximize" title="展开">${ic('Maximize2')}</button><button data-act="panel">${ic('X')}</button></div>
 <div class="panel" id="run"></div><div id="terminalTabs" hidden></div><div class="panel" id="problems"></div><div class="panel" id="sample"><div><select id="cases"><option>自定义样例</option></select><button data-act="sample" class="primary">${ic('Play')} 测试</button></div><textarea id="stdin" placeholder="标准输入"></textarea><textarea id="expected" placeholder="预期输出"></textarea><pre id="actual">等待运行</pre></div><pre class="panel" id="log"></pre></div>
 </div></main>
<footer><button data-act="git">${ic('GitBranch', 15)}<span id="branch">Git</span></button><button data-act="props" id="projectName"></button><div class="grow"></div><span id="position"></span><span id="encoding"></span><span id="language">Super Dev</span><button data-act="tools">${ic('Boxes', 15)} 工具中心</button><button id="aiStatus" title="AI 助手">${ic('Sparkles', 16)} AI</button></footer><div id="toast"></div>`
if (native) {
  const win = getCurrentWindow()
  const sync = async () => {
    const max = await win.isMaximized(),
      button = $('#winMax')
    button.title = max ? '还原' : '最大化'
    button.setAttribute('aria-label', button.title)
    button.innerHTML = ic(max ? 'Copy' : 'Square', max ? 15 : 13)
  }
  $('#winMin').onclick = () => win.minimize()
  $('#winMax').onclick = () => win.toggleMaximize()
  $('#winClose').onclick = () => win.close()
  win.onResized(sync)
  sync()
}
$('#aiStatus').onclick = (e) => {
  const rect = e.currentTarget.getBoundingClientRect()
  popup(groups.aiMenu.slice(1), rect.right, rect.top)
  const menu = $('#popup')
  menu.style.top = Math.max(4, rect.top - menu.offsetHeight - 5) + 'px'
}
function compilers() {
  $('#compiler').innerHTML = opt(p.compilers, p.compiler, toolName) + `<option value="">配置工具链…</option>`
  $('#compiler').title = p.compiler
  $('#std').value = p.std
}
compilers()
$('#compiler').onchange = (e) => {
  if (!e.target.value) {
    compilers()
    return setup()
  }
  p.compiler = e.target.value
  persist()
  compilers()
}
$('#std').onchange = (e) => {
  p.std = e.target.value
  persist()
}
function onResize(handle, fn) {
  $(handle).onpointerdown = (e) => {
    const h = e.currentTarget
    h.setPointerCapture(e.pointerId)
    document.body.classList.add('resizing')
    h.onpointermove = fn
    h.onlostpointercapture = () => {
      h.onpointermove = null
      document.body.classList.remove('resizing')
      persist()
    }
  }
}
onResize('#sideHandle', (e) => {
  p.sideWidth = Math.max(195, Math.min(innerWidth * 0.48, e.clientX - 50))
  document.documentElement.style.setProperty('--side', p.sideWidth + 'px')
})
onResize('#bottomHandle', (e) => {
  p.bottomHeight = Math.max(135, Math.min(innerHeight * 0.7, innerHeight - e.clientY - 26))
  document.documentElement.style.setProperty('--bottom', p.bottomHeight + 'px')
})
onResize('#splitHandle', (e) => {
  const r = $('#groups').getBoundingClientRect()
  $('#groups').style.setProperty(
    '--ratio',
    Math.min(
      78,
      Math.max(22, 100 * (vertical ? (e.clientY - r.y) / r.height : (e.clientX - r.x) / r.width)),
    ) + '%',
  )
})
function dismiss() {
  closePopup()
  settingsView?.destroy()
  settingsView = null
  $('#overlays').replaceChildren()
}
function dialog(title, icon, body, cls = '') {
  dismiss()
  $('#overlays').innerHTML =
    `<div class="backdrop"><article class="dialog ${cls}"><div class="dialogHead">${ic(icon, 21)}<b>${esc(title)}</b><div class="grow"></div><button data-dismiss>${ic('X')}</button></div>${body}</article></div>`
  $('[data-dismiss]').onclick = dismiss
  return $('.dialog')
}
function ask(
  title,
  value = '',
  description = '',
  choices = [
    ['yes', '确定'],
    ['cancel', '取消'],
  ],
) {
  return new Promise((resolve) => {
    const el = dialog(
      title,
      'Info',
      `<div class="pad">${description ? `<p>${esc(description)}</p>` : ''}${value === null ? '' : `<input id="answer" value="${esc(value)}">`}<div class="end">${choices.map(([id, t], i) => `<button data-answer="${id}" class="${!i ? 'primary' : 'soft'}">${t}</button>`).join('')}</div></div>`,
      'small',
    )
    el.dataset.prompt = 'true'
    const done = (v) => {
      dismiss()
      resolve(v)
    }
    const cancel = () => done(null)
    $('[data-dismiss]', el).onclick = cancel
    el.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        cancel()
      }
      if (e.key === 'Enter' && e.target.id === 'answer') $('[data-answer]', el).click()
    }
    $$('[data-answer]', el).forEach(
      (b) =>
        (b.onclick = () =>
          done(
            b.dataset.answer === 'cancel' ? null : value === null ? b.dataset.answer : $('#answer').value,
          )),
    )
    const entry = $('#answer') || $('[data-answer]', el)
    entry.focus()
    entry.select?.()
  })
}
let closeTimer
function closePopup() {
  clearTimeout(closeTimer)
  $('#popup')?.remove()
  $('[data-menu].active')?.classList.remove('active')
}
function showMenu(b) {
  if ($('.dialog')) return
  clearTimeout(closeTimer)
  if (b.classList.contains('active') && $('#popup')) return
  const r = b.getBoundingClientRect()
  popup(groups[b.dataset.menu].slice(1), r.x, r.bottom)
  b.classList.add('active')
  $('#popup').onpointerenter = () => clearTimeout(closeTimer)
  $('#popup').onpointerleave = scheduleClose
}
function scheduleClose() {
  clearTimeout(closeTimer)
  closeTimer = setTimeout(closePopup, 220)
}
for (const b of $$('[data-menu]')) {
  b.onpointerenter = (e) => {
    if (e.pointerType === 'mouse') showMenu(b)
  }
  b.onpointerleave = scheduleClose
}
window.addEventListener('blur', closePopup)
function popup(ids, x, y, info = {}) {
  closePopup()
  context = info
  const m = document.createElement('div')
  m.id = 'popup'
  m.innerHTML = ids
    .filter((id) => id === '-' || actions[id])
    .map((id) =>
      id === '-'
        ? '<hr>'
        : `<button data-act="${id}">${ic(actions[id][0])}${actions[id][1]}<span class="grow"></span><kbd>${esc(shortcut(id))}</kbd></button>`,
    )
    .join('')
  document.body.append(m)
  m.style.left = Math.max(4, Math.min(innerWidth - m.offsetWidth - 6, x)) + 'px'
  m.style.top = Math.max(4, Math.min(innerHeight - m.offsetHeight - 6, y)) + 'px'
}
document.addEventListener('contextmenu', (e) => e.preventDefault(), true)
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#popup,[data-menu]')) closePopup()
})
document.addEventListener('click', (e) => {
  let b = e.target.closest('[data-menu],[data-act],[data-panel]')
  if (!b || ($('.dialog') && b.closest('.menurow'))) return
  let { menu, act, panel } = b.dataset
  if (menu) return showMenu(b)
  if (b.classList.contains('nav') && side === act && !$('aside').hidden) {
    $('aside').hidden = true
    b.classList.remove('active')
    return
  }
  if (act === 'debug' && b.classList.contains('nav')) {
    $('aside').hidden = false
    return renderSide('debug')
  }
  if (act) {
    let info = b.closest('#popup') ? context : {}
    closePopup()
    dispatch(act, info)
  }
  if (panel) showPanel(panel)
})
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape') {
      closePopup()
      $('[data-dismiss]')?.click()
      return
    }
    if (
      $('.dialog') ||
      (e.target.matches('input,textarea,select') &&
        !e.target.closest('.cm-editor,.xterm') &&
        !e.key.startsWith('F')) ||
      (e.target.closest('.xterm') &&
        !(e.key.startsWith('F') || (e.ctrlKey && (e.key === 'j' || e.code === 'Backquote'))))
    )
      return
    let key =
      (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') +
      (e.altKey ? 'Alt+' : '') +
      (e.shiftKey ? 'Shift+' : '') +
      (e.code === 'BracketLeft'
        ? '['
        : e.code === 'Backquote'
          ? '`'
          : e.code === 'Space'
            ? 'Space'
            : e.key.length === 1
              ? e.key.toUpperCase()
              : e.key)
    const act = Object.keys(actions).find((k) => shortcut(k).toLowerCase() === key.toLowerCase())
    if (
      !act ||
      (['undo', 'redo', 'copy', 'paste', 'cut', 'comment'].includes(act) && e.target.closest('.cm-editor'))
    )
      return
    e.preventDefault()
    e.stopPropagation()
    if (act === 'new')
      return add({
        name: '未命名' + (serial + 1) + '.' + p.defaultLang,
        text: p.templates[p.defaultLang],
        dirty: true,
      })
    dispatch(act)
  },
  true,
)
function recent(path) {
  if (!path) return
  p.recent = [path, ...p.recent.filter((x) => x !== path)].slice(0, 14)
  persist()
}
function footer() {
  const d = active()
  const kind = runKind(workspace, d?.special ? null : d)
  actions.go[1] = $('.mainRun span').textContent =
    { python: '运行', js: '运行', web: '启动本地服务器', markdown: '预览' }[kind] || '编译运行'
  $('#projectName').textContent = proj?.name || workspace?.file || base(root) || '未打开文件夹'
  $('#position').textContent = d?.line ? `行 ${d.line}，列 ${d.col}` : ''
  $('#encoding').textContent =
    d && !d.special ? (d.encoding || 'UTF-8') + '  ' + (d.crlf ? 'CRLF' : 'LF') : ''
  $('#language').textContent = d
    ? { cpp: 'C++', py: 'Python', js: 'JavaScript', html: 'HTML', dev: 'Dev-C++' }[ext(d.name)] || ext(d.name)
    : 'Super Dev'
}
function tabUI() {
  const split = sets[1].docs.length > 0 || sets[1].empty
  $('#groups').classList.toggle('split', !!split)
  $('#groups').classList.toggle('vertical', vertical)
  $$('section[data-group]').forEach((el, i) => {
    let g = sets[i]
    el.classList.toggle('focused', i === current)
    let bar = $('.tabs', el)
    let left = bar.scrollLeft
    bar.innerHTML = g.docs.length
      ? g.docs
          .map(
            (d) =>
              `<div class="tab ${g.active === d ? 'selected' : ''}" data-tab="${d.id}" draggable="true" title="${esc(d.path || d.name)}">${d.special ? ic(d.icon) : fileIcon(d.name)}<span>${esc(d.name)}</span><button data-close>${ic(d.dirty ? 'Circle' : 'X', 14, d.dirty ? 'dirty' : '')}</button></div>`,
          )
          .join('')
      : `<div class="tab selected">${ic(i ? 'Columns2' : 'House')}${i ? '新编辑组' : '欢迎使用'}${i ? `<button data-collapse>${ic('X', 14)}</button>` : ''}</div>`
    bar.scrollLeft = left
    const selected = $('.selected', bar)
    if (selected && !document.body.classList.contains('movingTab')) {
      const b = bar.getBoundingClientRect(),
        t = selected.getBoundingClientRect()
      if (t.left < b.left) bar.scrollLeft += t.left - b.left
      else if (t.right > b.right) bar.scrollLeft += t.right - b.right
    }
  })
  footer()
}
function focus(i) {
  current = i
  $$('section[data-group]').forEach((el, k) => el.classList.toggle('focused', k === i))
  footer()
}
function surface(i) {
  return $(`section[data-group="${i}"] .surface`)
}
function release(i) {
  let g = sets[i]
  if (g.view) {
    if (g.active) g.active.state = g.view.state
    g.view.destroy()
    g.view = null
  }
}
async function display(i = 0, d = null, grab = true) {
  const g = sets[i]
  release(i)
  g.active = d
  let node = surface(i)
  node.replaceChildren()
  if (grab) focus(i)
  tabUI()
  if (!d) return welcome(node, i)
  if (d.special) return d.render(node)
  let { create } = await code()
  if (g.active !== d || g.view) return
  node.innerHTML = `<div class="crumb">${ic('Folder', 14)}${esc(base(dir(d.path)) || '未保存')} ${ic('ChevronRight', 14)}${fileIcon(d.name)}${esc(d.name)}<div class="grow"></div>${['md', 'markdown', 'html', 'htm'].includes(ext(d.name)) ? btn('preview', true) : ''}</div><div class="editor"></div>`
  g.view = create(
    $('.editor', node),
    d,
    p,
    () => {
      if (!$('[data-tab="' + d.id + '"] .dirty')) tabUI()
      if (/\.(html?|css|md|markdown)$/i.test(d.name))
        for (const g of sets) if (g.active?.preview) g.active.update?.()
    },
    (kind, data) => {
      let index = sets.findIndex((x) => x.active === d)
      if (index < 0) return
      if (kind === 'focus') focus(index)
      if (kind === 'pos') {
        ;[d.line, d.col] = data
        footer()
      }
      if (kind === 'context')
        popup(
          [
            'definition',
            'implementation',
            'aiComplete',
            'assistant',
            'agent',
            '-',
            'cut',
            'copy',
            'paste',
            'comment',
            'format',
            '-',
            'point',
            'move',
          ],
          data.clientX,
          data.clientY,
        )
      if (kind === 'definition') navigate(false)
      if (kind === 'completion') return semantic('completion', d, data.state, data.pos)
      if (kind === 'hint') hint()
      if (kind === 'unhint') $('#hint')?.remove()
      if (kind === 'zoom') {
        p.size = Math.max(10, Math.min(36, p.size + data))
        theme()
        persist()
      }
      if (kind === 'point') renderSide('debug')
    },
  )
  g.view.configure()
  if (grab) g.view.focus()
  $('[data-tab="' + d.id + '"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
async function add(doc, i = current) {
  const d = { id: ++serial, points: new Set(), ...doc }
  sets[i].docs.push(d)
  await display(i, d)
  if (side === 'explorer') renderSide(side)
  return d
}
function choice(title, items) {
  if (items.length < 2) return items[0]
  return new Promise((resolve) => {
    const el = dialog(
      title,
      'Layers',
      `<div class="pad">${items.map((name, i) => `<button class="treeRow" data-option="${i}" title="${esc(name)}">${fileIcon(name)}<span>${esc(name)}</span></button>`).join('')}</div>`,
    )
    const done = (x) => {
      dismiss()
      resolve(x)
    }
    $('[data-dismiss]', el).onclick = () => done(null)
    $$('[data-option]', el).forEach((b) => (b.onclick = () => done(items[+b.dataset.option])))
  })
}
async function openFolder(path, selected = '') {
  const list = await api('list', { path })
  const ws = detectWorkspace(list, selected)
  const alternatives = ws.projects.filter((f) => ext(f) === ext(ws.file) && ['sln', 'dev'].includes(ext(f)))
  if (!selected && alternatives.length > 1) {
    const file = await choice('选择项目', alternatives)
    if (!file) return
    return openFolder(path, file)
  }
  if (ws.kind === 'dev') $('aside').hidden = false
  if (ws.kind === 'dev') return open(path + '/' + ws.file)
  if (ws.kind === 'sln') {
    const sln = solutionInfo((await read(path + '/' + ws.file)).text)
    ws.solution = sln
    ws.config = sln.configs.find((c) => /^Debug\|x64$/i.test(c)) || sln.configs[0] || 'Debug|x64'
  }
  root = path
  workspace = ws
  proj = null
  opened.clear()
  $('aside').hidden = false
  const initial =
    {
      python: ws.python || ws.requirements,
      web: ws.html,
      cmake: ws.source || ws.file,
      make: ws.source || ws.file,
      sln: ws.file,
    }[ws.kind] ||
    ws.source ||
    ws.python ||
    ws.html
  if (initial) await open(path + '/' + initial, current, true)
  else if (active()?.path && !active().path.startsWith(root + '/')) await dispatch('welcome')
  footer()
  await renderSide('explorer')
}
async function open(path, i = current, raw = false) {
  if (!path) return
  if (!raw && ext(path) === 'sln') return openFolder(dir(path), base(path))
  if (ext(path) === 'dev') {
    let data = await api('project', { args: ['open', path, p.migrate ? 'migrate' : '', '', '', p.codec] })
    proj = data
    workspace = detectWorkspace(await api('list', { path: data.root }), base(path))
    root = data.root
    opened.clear()
    recent(path)
    footer()
    renderSide('explorer')
    if (data.skipped) toast('未转换：' + data.skipped, true)
    let first = data.units.find((f) => /(\.c|\.cpp|\.cc|\.cxx)$/i.test(f))
    if (first) await open(first, i)
    return
  }
  const existing = all().find((d) => d.path === path)
  if (existing)
    return display(
      sets.findIndex((g) => g.docs.includes(existing)),
      existing,
    )
  const file = await read(path)
  recent(path)
  root ||= dir(path)
  await add({ ...file, path, name: base(path), text: file.text.replaceAll('\r\n', '\n') }, i)
}
async function save(d = active(), as = false) {
  if (!d || d.special) return false
  let path = !d.path || as ? await pick('save', d.name) : d.path
  if (!path) return false
  if (all().some((x) => x !== d && x.path === path)) throw Error('文件已在其他标签中打开')
  const text = d.text
  await api('save', {
    path,
    backup: d.encoding === 'GB18030',
    text: (d.bom ? '\uFEFF' : '') + (d.crlf ? text.replaceAll('\n', '\r\n') : text),
  })
  let changed = ext(d.name) !== ext(path)
  d.path = path
  d.name = base(path)
  d.dirty = d.text !== text
  d.encoding = 'UTF-8'
  root ||= dir(path)
  if (changed) {
    let k = sets.findIndex((g) => g.active === d)
    if (k >= 0) release(k)
    d.state = null
    if (k >= 0) await display(k, d)
  }
  recent(path)
  tabUI()
  renderSide(side)
  return !d.dirty
}
async function discard(d) {
  if (!d?.dirty) return true
  let r = await ask('保存更改？', null, d.name + ' 有未保存的修改。', [
    ['save', '保存'],
    ['skip', '不保存'],
    ['cancel', '取消'],
  ])
  return r === 'skip' || (r === 'save' && (await save(d)))
}
async function closeDoc(d = active()) {
  if (!d || !all().includes(d) || !(await discard(d))) return
  const associated = all().find((x) => x.preview === d.id)
  if (associated) await closeDoc(associated)
  const i = sets.findIndex((g) => g.docs.includes(d)),
    g = sets[i],
    idx = g.docs.indexOf(d)
  g.docs.splice(idx, 1)
  if (g.active === d) {
    if (i && !g.docs.length) g.empty = false
    await display(i, g.docs[idx] || g.docs.at(-1) || null)
  }
  normalize()
  tabUI()
  renderSide(side)
}
function normalize() {
  if (!sets[1].docs.length && !sets[1].empty) focus(0)
  if (!sets[0].docs.length && sets[1].docs.length && !sets[0].empty) {
    release(1)
    const d = sets[1].active
    sets[0].docs = sets[1].docs
    sets[1] = { docs: [], view: null, active: null }
    display(0, d)
  }
}
async function moveDoc(d, to, idx) {
  if (!d) return
  let from = sets.findIndex((g) => g.docs.includes(d)),
    g = sets[from]
  if (from === to) {
    g.docs.splice(g.docs.indexOf(d), 1)
    g.docs.splice(idx ?? g.docs.length, 0, d)
    tabUI()
    return
  }
  g.docs.splice(g.docs.indexOf(d), 1)
  if (g.active === d) await display(from, g.docs.at(-1) || null, false)
  sets[to].docs.splice(idx ?? sets[to].docs.length, 0, d)
  sets[to].empty = false
  if (from === 1 && !g.docs.length) g.empty = false
  await display(to, d)
  tabUI()
}
function split(down = false) {
  const changed = vertical !== down
  vertical = down
  if (sets[1].docs.length || sets[1].empty) {
    if (changed) return tabUI()
    if (sets[1].docs.length) {
      release(1)
      sets[0].docs.push(...sets[1].docs)
      sets[1].docs = []
    }
    sets[1].empty = false
    display(1, null, false)
    focus(0)
    tabUI()
    return
  }
  sets[1].empty = true
  if (sets[0].docs.length > 1 && active()) moveDoc(active(), 1)
  else display(1, null)
}
for (let el of $$('section[data-group]')) {
  let i = +el.dataset.group
  el.addEventListener('pointerdown', () => focus(i), true)
  el.onclick = (e) => {
    if (e.target.closest('[data-collapse]')) {
      sets[1].empty = false
      normalize()
      return tabUI()
    }
    let tab = e.target.closest('[data-tab]')
    if (!tab) return
    let d = all().find((x) => x.id === +tab.dataset.tab)
    if (e.target.closest('[data-close]')) closeDoc(d)
    else if (d !== sets[i].active) display(i, d)
  }
  el.oncontextmenu = (e) => {
    let t = e.target.closest('[data-tab]')
    if (t) {
      e.preventDefault()
      popup(['save', 'move', 'copyPath', 'close'], e.clientX, e.clientY, {
        doc: all().find((x) => x.id === +t.dataset.tab),
      })
    }
  }
  el.ondragstart = (e) => {
    let t = e.target.closest('[data-tab]')
    if (t) {
      document.body.classList.add('movingTab')
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('app/tab', t.dataset.tab)
    }
  }
  el.ondragover = (e) => {
    if (!e.dataTransfer.types.some((t) => ['app/tab', 'app/file'].includes(t))) return
    e.preventDefault()
    if (!el.classList.contains('drop')) {
      $$('section.drop').forEach((x) => x.classList.remove('drop'))
      el.classList.add('drop')
    }
  }
  el.ondragleave = (e) => {
    if (e.relatedTarget && !el.contains(e.relatedTarget)) el.classList.remove('drop')
  }
  el.ondrop = async (e) => {
    el.classList.remove('drop')
    let id = +e.dataTransfer.getData('app/tab'),
      path = e.dataTransfer.getData('app/file')
    if (!id && !path) return
    e.preventDefault()
    let tab = e.target.closest('[data-tab]')
    let idx = tab ? sets[i].docs.findIndex((x) => x.id === +tab.dataset.tab) : undefined
    if (path && !all().find((x) => x.path === path)) return open(path, i)
    if (tab && id === +tab.dataset.tab) return
    await moveDoc(
      all().find((x) => (id ? x.id === id : x.path === path)),
      i,
      idx,
    )
  }
}

for (const event of ['dragend', 'drop'])
  document.addEventListener(
    event,
    () => {
      document.body.classList.remove('movingTab')
      $$('section.drop').forEach((el) => el.classList.remove('drop'))
    },
    true,
  )
function welcome(node, i) {
  if (i || sets[1].docs.length) {
    node.innerHTML = `<div class="emptyGroup">${ic('Columns2', 42)}<h3>拖动标签到这里</h3><p>也可以打开另一份文件，独立编辑</p><div>${btn('open', true, 'soft')} ${btn('new', true, 'soft')}</div></div>`
    return
  }
  node.innerHTML = `<div class="welcome scroller"><div class="homeContent">
 <div class="hero"><div class="heroArt"><svg viewBox="0 0 460 212" fill="none"><defs><linearGradient id="plane" x2="1" y2=".9"><stop stop-color="#6acaff" stop-opacity=".34"/><stop offset="1" stop-color="#2953fd" stop-opacity=".04"/></linearGradient><linearGradient id="stroke"><stop stop-color="#88e7ff"/><stop offset="1" stop-color="#3c60ef"/></linearGradient></defs>
 ${Array.from({ length: 5 }, (_, i) => `<path transform="translate(${i * 19} ${i * -8})" d="M89 136 Q74 126 93 115L217 48Q231 40 246 49L350 105Q365 114 346 125L219 193Q207 199 193 192Z" fill="url(#plane)" stroke="url(#stroke)" opacity="${0.16 + i * 0.14}"/>`).join('')}
 <path stroke="#7ddfff" opacity=".63" d="M5 121 137 51Q148 45 160 51L219 84 M292 143l61 33q11 6 21 0l80-44" stroke-dasharray="4 6"/><g fill="#8ee6ff"><circle cx="147" cy="48" r="3"/><circle cx="374" cy="176" r="3"/><circle cx="122" cy="159" r="3"/></g></svg><img src="/mark.svg"></div>
 <div class="heroText"><div class="eyebrow">SUPER DEV <span>${version}</span></div><h1>创意无限</h1><p lang="en">Creative Infinite.</p></div></div>
 <div class="startCards">${[
   ['new', 'FilePlus2', '新建文件', 'C++ · Python · Web'],
   ['folder', 'FolderOpen', '打开文件夹', '浏览本地工作区'],
   ['project', 'Layers', '创建项目', '从 Dev-C++ 模板开始'],
 ]
   .map(
     ([id, icon, title, hint], n) =>
       `<button class="startCard tint${n}" data-act="${id}"><span>${ic(icon, 23)}</span><div><b>${title}</b><small>${hint}</small></div>${ic('ChevronRight', 16)}</button>`,
   )
   .join('')}</div>
 <div class="homeCols"><div><h3>${ic('History', 19)}最近打开 <div class="grow"></div>${p.recent.length ? '<button id="forget">清空</button>' : ''}</h3>
 ${
   p.recent.length
     ? p.recent
         .slice(0, 6)
         .map(
           (path) =>
             `<button class="recent" data-path="${esc(path)}">${fileIcon(path)}<div><b>${esc(base(path))}</b><small>${esc(dir(path))}</small></div>${ic('ArrowUpRight', 15)}</button>`,
         )
         .join('')
     : `<div class="noRecent">${ic('FolderOpen', 31)}<span>打开文件后，可以在这里继续工作</span>${btn('open', true, 'soft')}</div>`
 }
 </div><div><h3>${ic('Compass', 18)}开始探索</h3>${[
   ['tools', 'Boxes', '配置开发环境', '管理编译器和开发工具'],
   ['defaults', 'CodeXml', '自定义默认源', '预览并编辑初始代码'],
   ['extensions', 'Blocks', '导入扩展', 'VSIX 主题与代码片段'],
   ['setup', 'BookOpen', '功能引导', '重新查看入门指南'],
 ]
   .map(
     ([id, icon, title, hint]) =>
       `<button class="recent" data-act="${id}">${ic(icon, 20)}<div><b>${title}</b><small>${hint}</small></div>${ic('ChevronRight', 15)}</button>`,
   )
   .join('')}</div></div>
 </div></div>`
  if ($('#forget', node))
    $('#forget', node).onclick = () => {
      p.recent = []
      persist()
      welcome(node, i)
    }
  $$('[data-path]', node).forEach((b) => (b.onclick = () => open(b.dataset.path)))
}
function setup(index = 0) {
  const steps = [
    ['Palette', '选择你的工作空间', '主题、文字与代码配色可以随时在设置中调整。'],
    ['Boxes', '连接开发工具', 'Super Dev 不内置编译器。选择本机工具链，或在工具中心从官方源下载。'],
    ['Command', '准备开始', '常用操作就在菜单下方。按 Ctrl + Shift + P 可搜索更多命令。'],
  ]
  let [icon, title, hint] = steps[index]
  let dialogEl = dialog(
    '初次使用',
    icon,
    `<div class="intro"><div class="stepdots">${steps.map((_, i) => `<button data-step="${i}" class="${i <= index ? 'filled' : ''}"></button>`).join('')}</div><h1>${title}</h1><p>${hint}</p>
 ${index === 0 ? themeCards() : index === 1 ? `<div class="field"><b>默认 C++ 编译器</b><select id="firstCompiler">${opt(p.compilers, p.compiler)}<option value="">暂不配置</option></select></div><div class="firstTools"><button id="browse" class="soft">${ic('FolderOpen')}手动选择</button>${btn('tools', true, 'soft')}</div>` : `<div class="guide">${['new', 'open', 'go', 'split', 'shell', 'settings'].map((k) => `<div>${ic(actions[k][0], 21)}${actions[k][1]} <kbd>${esc(shortcut(k))}</kbd></div>`).join('')}</div>`}
 ${index === 1 ? `<button class="onlineTools soft" data-act="tools">${ic('CloudDownload')}在线下载编译器 <small>WinLibs GCC　·　LLVM-MinGW</small>${ic('ArrowRight')}</button>` : ''}
 <div class="end"><button id="skip">跳过引导</button><div class="grow"></div>${index ? `<button data-step="${index - 1}">上一步</button>` : ''}<button class="primary" id="next">${index === 2 ? '进入工作区' : '下一步'} ${ic('ArrowRight')}</button></div></div>`,
    'wizard',
  )
  $$('[data-step]', dialogEl).forEach((b) => (b.onclick = () => setup(+b.dataset.step)))
  bindThemes(dialogEl)
  if (index === 1) {
    $('#firstCompiler').onchange = (e) => {
      p.compiler = e.target.value
      compilers()
    }
    $('#browse').onclick = async () => {
      const path = await pick()
      if (path) {
        p.compilers = [...new Set([...p.compilers, path])]
        p.compiler = path
        compilers()
        setup(1)
      }
    }
  }
  const finish = () => {
    p.guided = true
    persist()
    dismiss()
  }
  $('#skip').onclick = finish
  $('[data-dismiss]').onclick = finish
  $('#next').onclick = () => (index === 2 ? finish() : setup(index + 1))
}
function themeCards() {
  return `<div class="themeCards">${[...Object.entries(palettes), ...p.extensions.flatMap((x) => (x.themes || []).map((t) => [t.name, t.colors]))].map(([name, c]) => `<button class="scheme ${p.theme === name ? 'chosen' : ''}" data-theme="${esc(name)}"><div style="background:${c[0]}"><div style="background:${c[1]}"><span style="background:${c[7]}"></span></div><div>${[50, 76, 58, 84, 41].map((w, i) => `<i style="width:${w}%;background:${c[8 + i]}"></i>`).join('')}</div></div><span>${esc(name)} ${ic('CheckCircle2', 15)}</span></button>`).join('')}</div>`
}
function bindThemes(el) {
  $$('[data-theme]', el).forEach(
    (b) =>
      (b.onclick = () => {
        p.theme = b.dataset.theme
        theme()
        persist()
        $$('[data-theme]', el).forEach((x) => x.classList.toggle('chosen', x === b))
      }),
  )
}
function field(key, name, hint, type = 'text', items = []) {
  return `<label class="field"><span><b>${name}</b><small>${hint}</small></span>${type === 'select' ? `<select data-key="${key}">${opt(items, p[key])}</select>` : type === 'check' ? `<input data-key="${key}" type="checkbox" ${p[key] ? 'checked' : ''}>` : `<div class="inputbox"><input data-key="${key}" value="${esc(p[key])}" type="${type === 'number' ? 'number' : 'text'}" step="${key === 'line' ? '.1' : '1'}">${type === 'path' ? `<button data-browse="${key}">${ic('FolderOpen')}</button>` : ''}</div>`}</label>`
}
async function settings(page = 'look', lang = p.defaultLang) {
  const pages = {
    look: ['Palette', '外观与字体', '选择主题并实时预览编辑器。'],
    editing: ['SlidersHorizontal', '编辑习惯', '设置缩进、自动换行和文件编码。'],
    defaults: ['NotebookPen', '默认源', '新文件会使用这里的代码。修改会自动保存到本机。'],
    compiler: ['Hammer', '编译与调试', '项目中的独立编译选项可能覆盖全局参数。'],
    runtime: ['Terminal', '运行环境', '可使用程序名或可执行文件的绝对路径。'],
    keys: ['Keyboard', '键盘快捷键', '点选快捷键并按下新的组合键。'],
    layout: ['PanelLeft', '布局与存储', '配置位置　' + esc(dataRoot + '/config')],
  }
  pages.assistant = ['Sparkles', 'AI 助手', '使用兼容 Chat Completions 的服务。仅在主动调用时发送代码。']
  let [icon, name, help] = pages[page]
  const el = dialog(
    '设置',
    'Settings',
    `<div class="pref"><div class="prefnav">${Object.entries(pages)
      .map(
        ([k, [ico, t]]) =>
          `<button data-page="${k}" class="${page === k ? 'active' : ''}">${ic(ico, 19)}${t}</button>`,
      )
      .join(
        '',
      )}</div><div class="prefbody scroller"><h2>${ic(icon, 23)}${name}</h2><p>${help}</p><div id="fields"></div></div></div>`,
    'settings',
  )
  $$('[data-page]').forEach((b) => (b.onclick = () => settings(b.dataset.page)))
  let fields = $('#fields')
  if (page === 'look')
    fields.innerHTML =
      themeCards() +
      field('font', '代码字体', '首选等宽字体，多个字体用逗号分隔。') +
      field('size', '字号', '10 – 36 像素，也可以 Ctrl + 滚轮缩放。', 'number') +
      field('line', '行高', '建议 1.5 – 2.0 倍字号。', 'number') +
      '<div class="mini"></div>'
  if (page === 'editing')
    fields.innerHTML =
      field('tab', '缩进宽度', '以空格数量为单位。', 'number') +
      field('wrap', '自动换行', '长行在编辑器边缘折行。', 'check') +
      field('migrate', '自动转换 Dev 项目', '打开时备份旧编码源码，并转为 UTF-8。', 'check') +
      field('codec', '原始编码', '选择旧项目使用的编码。', 'select', [
        'GB18030',
        'Big5',
        'Shift_JIS',
        'Windows-1252',
        'System',
      ])
  if (page === 'defaults')
    fields.innerHTML =
      field(
        'defaultLang',
        '新建文件默认语言',
        'Ctrl+N 根据这里的选择创建。',
        'select',
        Object.keys(p.templates),
      ) +
      `<div class="switch">${Object.keys(p.templates)
        .map(
          (k) => `<button data-lang="${k}" class="${lang === k ? 'active' : ''}">${k.toUpperCase()}</button>`,
        )
        .join(
          '',
        )}</div><div class="mini tall"></div><div class="end"><button id="resetSource">${ic('RotateCw')}恢复此语言的默认源</button></div>`
  if (page === 'compiler')
    fields.innerHTML =
      field('compiler', 'C++ 编译器', '选择 g++、clang++ 或 MSVC cl.exe。', 'path') +
      field('std', 'C++ 标准', 'GCC 和 Clang 的 -std 参数。', 'select', standards) +
      field('cstd', 'C 标准', '独立于 C++ 的语言设置。', 'select', [
        'gnu99',
        'gnu11',
        'gnu17',
        'gnu23',
        'c11',
        'c17',
        'c23',
      ]) +
      field('flags', 'C++ 编译参数', '例如 -Wall -O2') +
      field('cflags', 'C 编译参数', '附加到 C 编译命令末尾。') +
      field('link', '链接参数', '例如 -lws2_32') +
      field('gdb', '调试器', 'GDB 可执行路径。', 'path') +
      field('format', '格式化工具', '使用 clang-format。', 'path')
  if (page === 'runtime')
    fields.innerHTML =
      ['python', 'node', 'git', 'cmake']
        .map((k, i) =>
          field(
            k,
            ['Python', 'Node.js', 'Git', 'CMake'][i],
            [
              '运行 .py 文件的解释器。',
              '执行 JavaScript 文件。',
              '提供项目历史、差异和暂存。',
              'CMake 工程配置和构建。',
            ][i],
            'path',
          ),
        )
        .join('') + field('termSize', '终端字号', '设置字符大小。', 'number')
  if (page === 'runtime')
    fields.innerHTML +=
      field(
        'terminalProfile',
        '默认终端',
        'CMD 和 PowerShell 在内置面板运行。Windows Terminal 打开独立窗口。',
        'select',
        profiles,
      ) +
      (p.terminalProfile === '自定义'
        ? field('shell', '终端程序', '选择 Shell 或外部模拟器的可执行文件。', 'path') +
          field('shellArgs', '启动参数', '按顺序传入，例如 ["-NoLogo"]。') +
          field(
            'shellExternal',
            '使用独立模拟器',
            '独立运行时会把程序路径和参数追加到启动参数之后。',
            'check',
          )
        : '') +
      field(
        'external',
        'F11 使用独立终端',
        '仅 Windows。使用 Windows Terminal、自定义模拟器或系统控制台。',
        'check',
      )
  if (page === 'compiler')
    fields.innerHTML +=
      field('msbuild', 'MSBuild', '用于 Visual Studio 解决方案。', 'path') +
      field('make', 'Make', '用于 Makefile 或 Makefile.win。', 'path') +
      field(
        'semantic',
        'clangd 语义分析',
        '启用 C/C++ 补全、声明、定义与签名。额外占用内存，空闲 25 秒后自动退出。',
        'check',
      ) +
      field('clangd', 'clangd 路径', '可使用 LLVM 或 Qt Creator 随附的 clangd。', 'path')
  if (page === 'assistant') configureAI(fields, p, field, persist)
  if (page === 'keys') {
    fields.innerHTML =
      Object.entries(actions)
        .filter(([, v]) => v[2])
        .map(
          ([k, [icon, t]]) =>
            `<label class="field"><b>${ic(icon)} ${t}</b><input readonly data-shortcut="${k}" value="${esc(shortcut(k))}"></label>`,
        )
        .join('') + '<button id="restore">恢复默认</button>'
    $$('[data-shortcut]').forEach(
      (b) =>
        (b.onkeydown = (e) => {
          e.preventDefault()
          if (['Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(e.key)) return
          const key =
            (e.ctrlKey ? 'Ctrl+' : '') +
            (e.altKey ? 'Alt+' : '') +
            (e.shiftKey ? 'Shift+' : '') +
            (e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key)
          if (Object.keys(actions).some((k) => shortcut(k) === key)) return toast('快捷键已被使用', true)
          p.keys ??= {}
          p.keys[b.dataset.shortcut] = key
          b.value = key
          persist()
        }),
    )
    $('#restore').onclick = () => {
      p.keys = {}
      persist()
      settings(page)
    }
  }
  if (page === 'layout')
    fields.innerHTML =
      field('controls', '窗口按钮位置', '最小化、最大化和关闭按钮立即移到所选一侧。', 'select', [
        '右上角',
        '左上角',
      ]) +
      field('sideWidth', '侧栏宽度', '也可拖动侧栏边缘调整。', 'number') +
      field('bottomHeight', '面板高度', '终端、样例测试和输出共用。', 'number') +
      `<button class="soft" id="config">${ic('FolderOpen')}打开配置目录</button> ${btn('setup', true, 'soft')}`
  if (page === 'look')
    import('./preferences').then((m) => {
      if (el.isConnected) m.fontPicker($('[data-key=font]', el), api)
    })
  if ($('#config')) {
    $('#config').onclick = () => api('reveal', { path: dataRoot + '/config' })
    fields.insertAdjacentHTML(
      'beforeend',
      `<div class="row configBtns"><button id="exportPrefs" class="soft">${ic('Download')}导出设置 ZIP</button><button id="importPrefs" class="soft">${ic('FolderOpen')}导入设置 ZIP</button></div><p>包含主题、默认源、扩展和工具路径。不会包含最近文件、密钥、备份或浏览器数据。</p>`,
    )
    $('#exportPrefs').onclick = async () => {
      const path = await pick('save', 'SuperDev-settings.zip', dataRoot)
      if (!path) return
      const { pack } = await import('./preferences')
      await api('exportPrefs', {
        path: /\.zip$/i.test(path) ? path : path + '.zip',
        bytes: Array.from(pack(p)),
      })
      toast('设置已导出')
    }
    $('#importPrefs').onclick = async () => {
      const path = await pick('file', '', dataRoot)
      if (!path) return
      const { unpack } = await import('./preferences')
      const prefs = unpack(await api('importPrefs', { path }), p)
      if (
        !(await ask(
          '应用此配置？',
          null,
          '会替换本机设置、可执行工具路径和 AI 接口。请仅导入可信的备份。原设置保存在 config/studio.before-import.json。',
        ))
      )
        return
      await api('save', {
        path: dataRoot + '/config/studio.before-import.json',
        text: JSON.stringify(p, null, 2),
      })
      Object.assign(p, prefs)
      detect()
      await persist()
      theme()
      compilers()
      sets.forEach((g) => g.view?.configure())
      settings('layout')
      toast('已导入设置，新终端使用导入的配置')
    }
  }
  bindThemes(el)
  $$('[data-lang]').forEach((b) => (b.onclick = () => settings(page, b.dataset.lang)))
  if ($('#resetSource'))
    $('#resetSource').onclick = () => {
      p.templates[lang] = defaults.templates[lang]
      persist()
      settings(page, lang)
    }
  $$('[data-key]').forEach(
    (b) =>
      (b.onchange = () => {
        let k = b.dataset.key,
          v = b.type === 'checkbox' ? b.checked : b.value
        let range = {
          size: [10, 36],
          termSize: [10, 32],
          tab: [1, 12],
          line: [1.2, 2.8],
          sideWidth: [195, 620],
          bottomHeight: [130, 660],
        }[k]
        if (range) {
          v = Math.max(range[0], Math.min(range[1], +v))
          if (k !== 'line') v = Math.round(v)
          b.value = v
        }
        p[k] = v
        if (k === 'terminalProfile') {
          persist()
          return settings('runtime')
        }
        if (k === 'compiler' && v && !p.compilers.includes(v)) p.compilers.push(v)
        persist()
        theme()
        compilers()
        sets.forEach((g) => g.view?.configure())
        settingsView?.configure()
        for (let t of Object.values(terms)) {
          t.term.options.fontSize = p.termSize
          t.fit.fit()
        }
      }),
  )
  $$('[data-browse]').forEach(
    (b) =>
      (b.onclick = async (e) => {
        e.preventDefault()
        let path = await pick()
        if (path) {
          let input = $(`[data-key="${b.dataset.browse}"]`)
          input.value = path
          input.onchange()
        }
      }),
  )
  if ($('.mini')) {
    const { create } = await code()
    if (!el.isConnected) return
    const doc = {
      name: 'source.' + (page === 'look' ? 'cpp' : lang),
      text: page === 'look' ? defaults.templates.cpp : p.templates[lang],
    }
    settingsView = create($('.mini'), doc, p, (d) => {
      if (page === 'defaults') {
        p.templates[lang] = d.text
        persist()
      }
    })
  }
}

function clickableFiles(node) {
  $$('[data-file]', node).forEach((b) => {
    const path = b.dataset.file
    b.draggable = true
    b.ondragstart = (e) => e.dataTransfer.setData('app/file', path)
    b.onclick = async () => {
      await open(path)
      if (b.dataset.line) view()?.go(+b.dataset.line)
    }
    b.oncontextmenu = (e) => {
      e.preventDefault()
      popup(
        [
          'open',
          'move',
          'rename',
          'deleteFile',
          'copyPath',
          'reveal',
          ...(proj?.units.includes(path) ? ['remove'] : []),
        ],
        e.clientX,
        e.clientY,
        { path },
      )
    }
  })
}
const fileRow = (path, level = 0, name = base(path)) =>
  `<button data-file="${esc(path)}" class="treeRow ${active()?.path === path ? 'current' : ''}" style="padding-left:${8 + level * 14}px" title="${esc(path)}">${fileIcon(path)}<span>${esc(name)}</span></button>`
async function listFolder(parent, path, level = 0) {
  let items = await api('list', { path })
  items.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
  parent.innerHTML = items
    .map((f) =>
      f.dir
        ? `<div><button class="treeRow" style="padding-left:${6 + level * 14}px" data-dir="${esc(f.path)}">${ic('ChevronRight', 13)}${ic('Folder', 16, 'folder')}<span>${esc(f.name)}</span></button><div></div></div>`
        : fileRow(f.path, level),
    )
    .join('')
  clickableFiles(parent)
  $$('[data-dir]', parent).forEach((b) => {
    const path = b.dataset.dir
    function expand() {
      b.classList.add('expanded')
      listFolder(b.nextElementSibling, path, level + 1)
    }
    if (opened.has(path)) expand()
    b.onclick = () => {
      if (opened.delete(path)) {
        b.classList.remove('expanded')
        b.nextElementSibling.replaceChildren()
      } else {
        opened.add(path)
        expand()
      }
    }
    b.oncontextmenu = (e) => {
      e.preventDefault()
      popup(['new', 'mkdir', 'copyPath', 'reveal'], e.clientX, e.clientY, { folder: path, path })
    }
  })
}
async function renderSide(which = side) {
  side = which
  $$('.nav').forEach((b) => b.classList.toggle('active', b.dataset.act === side))
  const explorer = side === 'explorer'
  $('#side').innerHTML =
    `<div class="sideHead">${actions[side][1]}<div class="grow"></div>${explorer ? btn('new') + btn('folder') + (proj ? btn('props') : '') : ''}${btn('refresh')}</div><div class="sideBody scroller"></div>`
  const body = $('.sideBody')
  if (explorer) {
    body.innerHTML = `${
      all().length
        ? `<details open><summary>已打开  ·  ${all().length}</summary>${all()
            .map(
              (d) =>
                `<button class="treeRow ${active() === d ? 'current' : ''}" data-doc="${d.id}">${d.special ? ic(d.icon) : fileIcon(d.name)}<span>${esc(d.name)}</span>${d.dirty ? ic('Circle', 9, 'dirty') : ''}</button>`,
            )
            .join('')}</details>`
        : ''
    }
  ${proj ? `<details open><summary>${esc(proj.name)}  ·  DEV</summary>${proj.units.map((f, i) => fileRow(f, 0, [proj.fields['unit' + (i + 1) + '/folder'], base(f)].filter(Boolean).join(' / '))).join('')}<button data-act="add" class="treeRow">${ic('Plus')}添加项目文件</button></details>` : ''}
  ${root ? `<details ${proj ? '' : 'open'}><summary data-root>${esc(base(root))}</summary><div id="folderTree"></div></details>` : `<div class="emptySide">${ic('FolderTree', 34)}<b>还没有打开文件夹</b><p>打开目录或 .dev 项目，在此浏览文件和项目结构。</p>${btn('folder', true, 'primary')}${btn('open', true, 'soft')}</div>`}`
    $$('[data-doc]', body).forEach(
      (b) =>
        (b.onclick = () => {
          let d = all().find((x) => x.id === +b.dataset.doc)
          if (d)
            display(
              sets.findIndex((g) => g.docs.includes(d)),
              d,
            )
        }),
    )
    clickableFiles(body)
    body.oncontextmenu = (e) => {
      if (e.target.closest('[data-file],[data-dir]')) return
      const item = e.target.closest('[data-doc]')
      const path = all().find((d) => d.id === Number(item?.dataset.doc))?.path
      if (path) popup(['move', 'rename', 'deleteFile', 'copyPath', 'reveal'], e.clientX, e.clientY, { path })
      else if (root)
        popup(['new', 'mkdir', 'copyPath', 'reveal'], e.clientX, e.clientY, { folder: root, path: root })
    }
    if (root) {
      if (workspace?.file) {
        const project = document.createElement('div')
        project.className = 'workspaceInfo'
        project.innerHTML = `<select title="当前构建项目">${opt(workspace.projects, workspace.file)}</select>${workspace.solution ? `<select title="解决方案配置">${opt(workspace.solution.configs, workspace.config)}</select>${workspace.solution.projects.map((x) => fileRow(root + '/' + x.file, 0, x.title)).join('')}` : ''}${workspace.requirements ? btn('dependencies', true, 'soft') : ''}`
        $('select', project).onchange = (e) => openFolder(root, e.target.value)
        if (workspace.solution)
          $$('select', project)[1].onchange = (e) => {
            workspace.config = e.target.value
            workspace.target = null
          }
        clickableFiles(project)
        body.prepend(project)
      }
      await listFolder($('#folderTree', body), root)
    }
  } else if (side === 'git') await gitPanel(body)
  else if (side === 'outline' || side === 'search') {
    body.innerHTML = `<input id="query" placeholder="${side === 'outline' ? '筛选符号' : '输入关键词，回车搜索'}"><div id="hits"></div>`
    const hits = $('#hits', body),
      q = $('#query', body)
    const query = async () => {
      hits.replaceChildren()
      const files = await sources(side === 'search')
      let n = 0
      for (const file of files) {
        const rows = file.text.split('\n')
        for (let i = 0; i < rows.length; i++) {
          const row = rows[i].trim()
          if (
            !row.toLowerCase().includes(q.value.toLowerCase()) ||
            (side === 'outline' &&
              !/^(class |struct |(?:async )?def |function |(?:[\w:<>]+\s+)+\w+\s*\()/.test(row))
          )
            continue
          const b = document.createElement('button')
          b.className = 'treeRow'
          b.title = file.name + ':' + (i + 1) + ' ' + row
          b.innerHTML = ic('Braces', 15) + `<span>${esc(row)}</span><small>${i + 1}</small>`
          b.onclick = async () => {
            await focusSource(file)
            view()?.go(i + 1)
          }
          hits.append(b)
          if (++n >= 500) return
        }
      }
      if (!n) hits.innerHTML = '<div class="emptySide">没有匹配项</div>'
    }
    q.onkeydown = (e) => {
      if (e.key === 'Enter' && q.value) query()
    }
    if (side === 'outline') {
      q.oninput = query
      query()
    } else q.focus()
  } else if (side === 'debug') {
    body.innerHTML = `<div class="row">${['debug', 'continue', 'step', 'into', 'out', 'stop'].map((k) => btn(k)).join('')}</div><h4>断点</h4><div class="breaklist"></div><h4>局部变量</h4><div id="locals"></div><h4>监视表达式</h4><input id="watch" placeholder="输入表达式后回车"><div id="values"></div>`
    for (let d of all())
      for (let n of d.points) {
        const b = document.createElement('button')
        b.className = 'treeRow'
        b.innerHTML = ic('Circle', 12, 'red') + esc(d.name) + ':' + n
        b.onclick = async () => {
          await focusSource(d)
          view().go(n)
        }
        $('.breaklist', body).append(b)
      }
    $('#watch', body).onkeydown = (e) => {
      if (e.key === 'Enter') {
        sendTerm('run', 'display ' + e.target.value + '\r')
        e.target.value = ''
      }
    }
  } else if (side === 'extensions') {
    body.innerHTML = `<button class="primary" id="vsix">${ic('PackageOpen')}导入 VSIX</button><p>支持 VS Code 扩展中的配色和代码片段。不会执行扩展脚本。</p><input hidden type="file" accept=".vsix,.zip" id="localVsix"><h4>已安装</h4>${p.extensions.map((x, i) => `<div class="extCard">${ic('Blocks')}<b>${esc(x.name)}</b><button data-del="${i}">${ic('Trash2', 15)}</button><small>${x.snippets.length} 个片段 · ${x.themes.length} 个主题</small></div>`).join('')}`
    $('#vsix').onclick = () => $('#localVsix').click()
    $('#localVsix').onchange = async (e) => {
      let x = await (await import('./extensions')).load(e.target.files[0])
      p.extensions = p.extensions.filter((y) => y.name !== x.name)
      p.extensions.push(x)
      persist()
      renderSide()
      toast('已导入 ' + x.name)
    }
    $$('[data-del]', body).forEach(
      (b) =>
        (b.onclick = () => {
          p.extensions.splice(+b.dataset.del, 1)
          persist()
          theme()
          renderSide()
        }),
    )
  }
}
async function sources(scan = false) {
  const docs = all().filter((d) => !d.special)
  const paths = new Set(proj?.units || [])
  if (scan && root && !proj) {
    const dirs = [root]
    let count = 0
    while (dirs.length && count++ < 80 && paths.size < 400) {
      for (let e of await api('list', { path: dirs.shift() })) {
        if (e.dir && !/^(\.|node_modules|target|build|dist)/.test(e.name)) dirs.push(e.path)
        else if (!e.dir && /\.(c|h|cpp|py|ts|js|hpp|cxx|html|css|json|rc|md)$/i.test(e.name))
          paths.add(e.path)
      }
    }
  }
  for (let path of paths)
    if (!docs.some((d) => d.path === path)) {
      try {
        docs.push({ path, name: base(path), text: (await read(path)).text })
      } catch {}
    }
  return docs
}
async function focusSource(d) {
  if (d.id)
    await display(
      sets.findIndex((g) => g.docs.includes(d)),
      d,
    )
  else await open(d.path)
}
async function semantic(method, d, state, pos) {
  if (!p.semantic || !native || !d?.path || !/\.(h|c|cc|cpp|cxx|hpp)$/i.test(d.name)) return
  const line = state.doc.lineAt(pos),
    language = ext(d.name) === 'c' ? 'c' : 'cpp'
  const flags = ['-std=' + (language === 'c' ? p.cstd : p.std)]
  if (proj)
    for (let path of (proj.fields['project/includes'] || '').split(';').filter(Boolean))
      flags.push('-I' + path)
  const options = {
    tool: p.clangd,
    root: root || dir(d.path),
    compiler: p.compiler,
    bin: dir(p.compiler),
    flags,
  }
  try {
    return await api('semantic', {
      method,
      options,
      path: d.path,
      language,
      text: state.doc.toString(),
      position: { line: line.number - 1, character: pos - line.from },
    })
  } catch (e) {
    if (['declaration', 'definition'].includes(method)) toast('clangd · ' + e, true)
  }
}
async function navigate(impl) {
  let v = view()
  if (!v) return
  let pos = v.state.selection.main.head,
    w = v.state.wordAt(pos)
  if (!w) return
  const state = v.state
  const results = await semantic(impl ? 'definition' : 'declaration', active(), state, pos)
  if (v !== view() || state !== v.state) return
  const loc = results?.[0]
  if (loc?.path) {
    await open(loc.path)
    view()?.go(loc.range.start.line + 1, loc.range.start.character + 1)
    return
  }
  let name = v.state.sliceDoc(w.from, w.to).replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')
  let found = []
  for (let d of await sources())
    d.text.split('\n').forEach((line, i) => {
      if (new RegExp('^\\s*(?!return\\b)(?:[\\w:<>,*&]+\\s+)+(?:\\w+::)*' + name + '\\b').test(line))
        found.push({ d, i, body: !line.trim().endsWith(';') })
    })
  let hit = found.find((x) => x.body === impl) || found[0]
  if (!hit) return toast('没有找到定义')
  await focusSource(hit.d)
  view()?.go(hit.i + 1)
}
async function hint() {
  $('#hint')?.remove()
  let v = view()
  if (!v) return
  const n = v.state.selection.main.head,
    word = v.state.sliceDoc(Math.max(0, n - 100), n).match(/(\w+)\s*\($/)?.[1]
  if (!word) return
  let pos = v.coordsAtPos(n)
  if (!pos) return
  const signature = await semantic('signatureHelp', active(), v.state, n)
  let rows = (await sources())
    .flatMap((d) => d.text.split('\n'))
    .filter((l) => new RegExp('^\\s*(?:[\\w:<>,*&]+\\s+)+' + word + '\\s*\\(').test(l))
    .map((x) => x.split('{')[0])
  let builtin = {
    sort: 'std::sort(RandomIt first, RandomIt last, Compare comp = {})',
    printf: 'int printf(const char *format, ...)',
    print: 'print(*objects, sep=" ", end="\\n")',
    max: 'const T& max(const T& a, const T& b)',
    push_back: 'void push_back(const T& value)',
  }
  let text = signature?.signatures?.[signature.activeSignature || 0]?.label || rows[0] || builtin[word]
  if (!text || view() !== v || v.state.selection.main.head !== n) return
  let el = document.createElement('div')
  el.id = 'hint'
  el.textContent = text
  el.style.left = Math.min(pos.left, innerWidth - 540) + 'px'
  el.style.top = pos.top - 48 + 'px'
  document.body.append(el)
  setTimeout(() => el.remove(), 5500)
}
async function git(...args) {
  let r = await exec(p.git, ['-c', 'core.quotepath=false', '--no-pager', ...args])
  if (r.code) throw Error(r.error || r.out)
  return r.out
}
async function gitPanel(body) {
  if (!root) {
    body.innerHTML = `<div class="emptySide">${ic('FolderGit2', 36)}请先打开工作目录${btn('folder', true, 'primary')}</div>`
    return
  }
  let status
  try {
    status = await git('-c', 'status.relativePaths=false', 'status', '-sb', '--untracked-files=normal')
  } catch (e) {
    body.innerHTML = `<p>${esc(e.message)}</p>${btn('init', true, 'soft')}`
    return
  }
  let [head, ...rows] = status.trimEnd().split(/\r?\n/)
  if (!body.isConnected) return
  const remotes = (await git('remote')).trim().split(/\r?\n/).filter(Boolean)
  const repo = (await git('rev-parse', '--show-toplevel')).trim().replaceAll('\\', '/')
  if (!body.isConnected) return
  $('#branch').textContent = head.slice(3).split('...')[0]
  body.innerHTML = `<button class="gitBranch" data-act="checkout" title="签出分支">${ic('GitBranch', 18)}${esc($('#branch').textContent)}${ic('ChevronDown')}</button>
 <div class="gitTools">${['gitFetch', 'gitPull', 'branchNew', 'remoteAdd'].map((id) => btn(id, true)).join('')}</div>
 ${remotes.length ? `<details><summary>远程仓库 · ${remotes.length}</summary>${remotes.map((name) => `<div class="treeRow">${ic('Globe', 15)}${esc(name)}</div>`).join('')}</details>` : ''}
 <input id="message" placeholder="提交说明"><button class="primary" data-act="commit">${ic('Check')}提交已暂存更改</button>
 <details open><summary>文件变更 · ${rows.length}</summary><div id="status"></div></details><details open><summary>提交历史</summary><div id="history"></div></details>`
  for (let row of rows) {
    let file = row.slice(3).split(' -> ').pop().replace(/^"|"$/g, ''),
      staged = ![' ', '?'].includes(row[0])
    let b = document.createElement('button')
    b.className = 'treeRow'
    b.innerHTML =
      fileIcon(file) +
      `<span>${esc(base(file))}</span><small class="status${esc(row.trim()[0])}">${esc(row.slice(0, 2))}</small>`
    b.title = file
    b.onclick = () => open(repo + '/' + file)
    b.oncontextmenu = (e) => {
      e.preventDefault()
      popup(
        ['changes', ...(staged ? ['unstage'] : []), ...(row[1] !== ' ' ? ['stage'] : [])],
        e.clientX,
        e.clientY,
        { file: ':(top,literal)' + file, staged },
      )
    }
    $('#status', body).append(b)
  }
  if (head.startsWith('## No commits yet')) return
  let text = await git(
    'log',
    '--all',
    '--topo-order',
    '-100',
    '--date=short',
    '--format=%H%x09%P%x09%s%x09%an%x09%ad',
  )
  const data = graph(
    text
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((x) => x.split('\t')),
  )
  const width = 16 + Math.max(1, ...data.map((v) => v.before.length)) * 12,
    x = (i) => 10 + i * 12
  for (let [
    i,
    {
      lane,
      before,
      edges,
      hash,
      data: [msg, name, date],
    },
  ] of data.entries()) {
    let b = document.createElement('button')
    b.className = 'commit'
    const lines = edges
      .map(
        ([a, j]) =>
          `<path d="M${x(a)} 25 C${x(a)} 43 ${x(j)} 37 ${x(j)} 52" stroke="${colors[(a === lane ? j : a) % 6]}" />`,
      )
      .join('')
    b.innerHTML = `<svg width="${width}" height="52" fill="none" stroke-width="2">${before.map((v, j) => `<path d="M${x(j)} 0 V25" stroke="${colors[j % 6]}"/>`).join('')}${lines}<circle cx="${x(lane)}" cy="25" r="4.5" stroke="${colors[lane % 6]}" fill="${i ? 'var(--panel)' : colors[lane % 6]}"/></svg><div><b>${esc(msg)}</b><small>${esc(hash.slice(0, 7) + ' · ' + name + ' · ' + date)}</small></div>`
    b.title = msg
    b.onclick = async () =>
      diffView(hash.slice(0, 7) + ' · ' + msg, await git('show', '--no-color', '--format=', '--patch', hash))
    $('#history', body)?.append(b)
  }
}

async function diffView(title, patch) {
  const name = '差异 · ' + title
  const render = (node) => {
    const rows = patch.trimEnd().split('\n')
    const stats = [0, 0]
    const lines = rows.map((row) => {
      let style = 'context'
      if (/^(diff --git|index |--- |\+\+\+ |@@)/.test(row)) style = 'meta'
      else if (row.startsWith('+')) {
        style = 'added'
        stats[0]++
      } else if (row.startsWith('-')) {
        style = 'removed'
        stats[1]++
      }
      return `<div class="${style}">${esc(row) || ' '}</div>`
    })
    node.innerHTML = `<div class="crumb">${ic('GitPullRequest')}${esc(title)}<div class="grow"></div><b class="success">+${stats[0]}</b><b class="error">−${stats[1]}</b></div><div class="diff scroller"><div>${patch ? lines.join('') : '没有可显示的更改'}</div></div>`
  }
  let existing = all().find((d) => d.special && d.name === name)
  if (existing) existing.render = render
  return special(name, 'GitPullRequest', render)
}
async function special(name, icon, render) {
  let found = all().find((d) => d.special && d.name === name)
  if (found) return focusSource(found)
  return add({ name, special: true, icon, render })
}
const progress = new Map()
async function tools() {
  dismiss()
  await special('工具中心', 'Boxes', async (node) => {
    if (native) {
      ctx.tools = await api('scan')
      detect()
      compilers()
    }
    let db = (await import('./catalog.json')).default
    const meta = {
      GCC: ['gcc', 'WinLibs GCC', 'C / C++ 编译与 GDB 调试，适合使用 GNU 扩展的工程。', '#629dff'],
      LLVM: ['llvm', 'LLVM-MinGW', 'Clang 工具链，使用 UCRT 与 libc++。', '#be95ff'],
      CMake: ['cmake', 'CMake', '配置、生成并构建跨平台 C++ 工程。', '#27b7c9'],
      Git: ['git', 'Git for Windows', '提交、分支与版本管理。下载后手动安装。', '#f68867'],
      Qt: ['qt', 'Qt SDK', '通过 Qt 官方安装器选择 Qt 版本与组件。', '#55c984'],
      Node: [
        'nodejs',
        'Node.js',
        '自带 npm 的 JavaScript 运行环境。解压后可在设置中选择 node.exe。',
        '#65bd7c',
      ],
      Vue: ['vuejs', 'Vue.js', 'Vue 浏览器全局版。将下载的脚本复制到网页项目后通过 script 引入。', '#43b88d'],
      Docker: [
        'docker',
        'Docker Desktop',
        '管理容器与镜像。下载后手动安装，需启用 Windows 虚拟化支持。',
        '#3893ff',
      ],
      Python: ['python', 'Python', 'Python 解释器与包管理器。下载后手动安装。', '#e5bc51'],
    }
    node.innerHTML = `<div class="toolPage scroller"><div class="toolHeader"><div><h1>工具中心</h1><p>为 Windows x64 配置开发环境。压缩包校验后自动解压，安装程序需要手动启动。</p></div><button class="soft" data-act="settings">${ic('Settings2')} 环境设置</button></div><div class="toolsGrid">${Object.entries(
      meta,
    )
      .map(
        ([key, [icon, title, hint, c]]) =>
          `<div class="toolCard" data-tool="${key}" style="--brand:${c}"><div class="row"><span class="toolLogo"><img src="/tool-icons/${icon}.svg" width="36" height="36" alt=""></span><div><h3>${title}</h3><small>${new URL(db[key][0].url).host}</small></div></div><p>${hint}</p><select>${db[key].map((v, i) => `<option value="${i}">${esc(v.label)}  ${v.mb ? ' · ' + v.mb + ' MB' : ''}</option>`).join('')}</select><button class="soft download">${ic('CloudDownload')}${key === 'Vue' ? '从 jsDelivr 下载' : '从官方源下载'}</button><small class="downloadInfo"></small></div>`,
      )
      .join('')}</div>
  <h3>${ic('HardDrive')} 已发现的开发工具</h3><div class="installed">${ctx.tools.map((path) => `<div>${ic('CheckCircle2', 16, 'success')}${esc(path)}</div>`).join('') || '尚未检测到工具'}</div></div>`
    const installed = $('.installed', node)
    if (!installed) return
    const refresh = document.createElement('button')
    refresh.innerHTML = ic('RefreshCw') + ' 重新检测'
    refresh.onclick = () =>
      display(
        sets.findIndex((g) => g.active?.name === '工具中心'),
        all().find((d) => d.special && d.name === '工具中心'),
      )
    installed.previousElementSibling.append(refresh)
    for (let card of $$('.toolCard', node)) {
      const button = $('.download', card),
        select = $('select', card),
        details = $('.downloadInfo', card)
      const item = () => db[card.dataset.tool][+select.value]
      const update = () => {
        let v = item()
        details.textContent =
          progress.get(v.id) ||
          (v.hash
            ? 'SHA-256 校验 · ' + (v.url.endsWith('.zip') ? '自动解压' : '仅下载')
            : 'HTTPS 官方源 · 运行前请核对数字签名')
        details.title = v.url
        button.dataset.id = v.id
        button.disabled = progress.has(v.id)
      }
      select.onchange = update
      update()
      button.onclick = async () => {
        const v = item()
        if (
          !(await ask(
            '确认下载 ' + card.dataset.tool + '？',
            null,
            v.url + '\n\n保存到 ' + dataRoot + '/tools/' + v.id,
          ))
        )
          return
        progress.set(v.id, '连接中…')
        update()
        select.disabled = true
        try {
          let r = await api('download', v)
          ctx.tools = r.tools
          if (card.dataset.tool === 'Node' && p.node === 'node') p.node = r.path + '/node.exe'
          detect()
          persist()
          compilers()
          toast('下载完成：' + r.path)
          await api('reveal', { path: r.path })
        } finally {
          progress.delete(v.id)
          select.disabled = false
          update()
        }
      }
    }
  })
}
if (native)
  listen('download', ({ payload: x }) => {
    let text = '已下载 ' + Math.round(x.size / 1048576) + ' MB'
    progress.set(x.id, text)
    let b = $(`[data-id="${x.id}"]`)
    if (b) b.nextElementSibling.textContent = text
  })
async function newProject() {
  let entries = (await api('list', { path: ctx.home + '/Templates' })).filter(
    (e) => ext(e.path) === 'template',
  )
  let specs = await Promise.all(
    entries.map(async (f) => {
      let group = '',
        spec = {}
      for (let l of (await read(f.path)).text.split(/\r?\n/)) {
        if (l.startsWith('[')) group = l.slice(1, -1).toLowerCase()
        else if (l.includes('='))
          spec[group + '/' + l.slice(0, l.indexOf('=')).toLowerCase()] = l.slice(l.indexOf('=') + 1)
      }
      return spec
    }),
  )
  let icons = [
    'AppWindow',
    'SquareTerminal',
    'FileBox',
    'Boxes',
    'Folder',
    'Layers',
    'NotebookPen',
    'Globe',
    'Keyboard',
    'Sparkles',
    'PanelTop',
    'MonitorPlay',
    'Workflow',
    'Network',
    'Monitor',
  ]
  const el = dialog(
    '新建项目',
    'FolderPlus',
    `<div class="pad"><div class="projectgrid">${specs.map((s, i) => `<button data-spec="${i}" title="${esc(s['template/description'])}">${ic(icons[i], 24)}${esc(s['template/name'])}</button>`).join('')}</div>
 <p id="desc"></p><div class="row"><input id="title" value="NewProject"><select id="lang"><option>C++</option><option>C</option></select><button class="soft" id="location">${ic('FolderOpen')}选择父目录</button><div class="grow"></div><button id="create" class="primary">创建项目</button></div><small id="dest"></small></div>`,
  )
  let index = Math.max(
      0,
      specs.findIndex((s) => s['template/name'] === 'Console Application'),
    ),
    location = root
  function update() {
    $$('[data-spec]', el).forEach((b) => b.classList.toggle('active', +b.dataset.spec === index))
    $('#desc').textContent = specs[index]?.['template/description'] || ''
    $('#dest').textContent = location ? location + '/' + $('#title').value : '将在创建时选择父目录'
  }
  $$('[data-spec]', el).forEach(
    (b) =>
      (b.onclick = () => {
        index = +b.dataset.spec
        update()
      }),
  )
  $('#title').oninput = update
  $('#location').onclick = async () => {
    location = (await pick('folder')) || location
    update()
  }
  update()
  $('#create').onclick = async () => {
    const title = $('#title').value.trim(),
      spec = specs[index],
      cpp = $('#lang').value === 'C++'
    if (!title || /[\/\\:*?"<>|\r\n]/.test(title) || title === '.' || title === '..')
      throw Error('无效项目名')
    location ||= await pick('folder')
    if (!location) return
    let path = location + '/' + title
    await api('mkdir', { path })
    let units = []
    for (let i = 0; i < +spec['project/unitcount']; i++) {
      const k = 'unit' + i + '/' + (cpp ? 'cpp' : 'c'),
        name = spec[k + 'name']
      if (!name) continue
      if (/[\\/]/.test(name) || /[\\/]/.test(spec[k])) throw Error('模板文件名无效')
      await api('copy', { path: ctx.home + '/Templates/' + spec[k], dest: path + '/' + name })
      units.push(name)
    }
    if (spec['template/name'] === 'Animation Example')
      for (let file of ['ball.bmp', 'ballmask.bmp'])
        await api('copy', { path: ctx.home + '/Templates/' + file, dest: path + '/' + file })
    if (spec['project/icon'])
      await api('copy', {
        path: ctx.home + '/Icons/' + spec['project/icon'],
        dest: path + '/' + spec['project/icon'],
      })
    let text = `[Project]\nName=${title}\nVer=2\nUnitCount=${units.length}\nIsCpp=${+cpp}\n`
    for (let [k, v] of Object.entries(spec))
      if (k.startsWith('project/') && k !== 'project/unitcount') text += k.slice(8) + '=' + v + '\n'
    units.forEach((f, i) => {
      text += `\n[Unit${i + 1}]\nFileName=${f}\nCompileCpp=${+cpp}\nCompile=${+!ext(f).startsWith('h')}\nLink=${+!ext(f).startsWith('h')}\nPriority=1000\n`
    })
    let file = path + '/' + title + '.dev'
    await api('save', { path: file, text: text.replaceAll('\n', '\r\n') })
    dismiss()
    await open(file)
  }
}
async function updateProject(edits) {
  if (!proj) return
  proj = await api('project', {
    args: ['update', proj.file, '', '', '', p.codec],
    input: JSON.stringify(edits),
  })
  renderSide('explorer')
  footer()
}
function props() {
  if (!proj) return toast('请先打开 .dev 项目')
  const group = {
    常规: ['name', 'type', 'icon', 'iscpp', 'commandline', 'hostapplication'],
    编译与链接: [
      'compiler',
      'cppcompiler',
      'linker',
      'compilersettings',
      'includes',
      'libs',
      'objfiles',
      'resourceincludes',
      'makeincludes',
      'usecustommakefile',
      'custommakefile',
    ],
    输出: [
      'exeoutput',
      'objectoutput',
      'overrideoutput',
      'overrideoutputname',
      'privateresource',
      'includeversioninfo',
      'supportxpthemes',
    ],
    版本信息: [
      'major',
      'minor',
      'release',
      'build',
      'companyname',
      'filedescription',
      'fileversion',
      'productname',
      'productversion',
      'autoincbuildnr',
      'syncproduct',
    ],
  }
  let labels = {
    name: '项目名称',
    type: '项目类型',
    icon: '应用图标 (.ico)',
    iscpp: '默认 C++',
    commandline: '运行参数',
    compiler: 'C 编译参数',
    cppcompiler: 'C++ 编译参数',
    linker: '链接参数',
    compilersettings: 'Dev-C++ 编译器选项',
    includes: '头文件目录',
    libs: '库目录',
    exeoutput: '可执行文件目录',
    objectoutput: '目标文件目录',
    overrideoutput: '覆盖输出名称',
    overrideoutputname: '指定输出名称',
    includeversioninfo: '包含版本资源',
    supportxpthemes: '通用控件清单',
    custommakefile: 'Makefile 路径',
    usecustommakefile: '自定义 Makefile',
    hostapplication: '宿主程序',
    objfiles: '附加目标文件',
    resourceincludes: '资源包含目录',
    makeincludes: 'Makefile 包含文件',
    privateresource: '私有资源文件',
    major: '主版本号',
    minor: '次版本号',
    release: '发行号',
    build: '构建号',
    companyname: '公司名称',
    filedescription: '文件描述',
    fileversion: '文件版本',
    productname: '产品名称',
    productversion: '产品版本',
    autoincbuildnr: '自动增加构建号',
    syncproduct: '同步产品版本',
  }
  function control(k, key) {
    let val = proj.fields[key] ?? (['compile', 'link'].includes(k) ? '1' : '')
    if (k === 'icon')
      return `<div class="inputbox"><input data-prop="${key}" value="${esc(val)}" placeholder="选择 .ico 文件"><button type="button" id="pickIcon" title="从本机选择">${ic('FolderOpen')}</button><button type="button" id="gallery" title="Dev-C++ 图标库">${ic('LayoutGrid')}</button></div>`
    if (k === 'type')
      return `<select data-prop="${key}">${opt(['0', '1', '2', '3'], val, (x) => ['Windows GUI', '控制台', '静态库', '动态库'][x])}</select>`
    if (
      [
        'iscpp',
        'compile',
        'link',
        'compilecpp',
        'overrideoutput',
        'includeversioninfo',
        'supportxpthemes',
        'usecustommakefile',
        'syncproduct',
        'autoincbuildnr',
      ].includes(k)
    )
      return `<input type="checkbox" data-prop="${key}" ${val === '1' ? 'checked' : ''}>`
    return `<input data-prop="${key}" value="${esc(val)}">`
  }
  const el = dialog(
    '项目属性 · ' + proj.name,
    'FileCog',
    `<div class="pad"><div class="propBody scroller">${Object.entries(group)
      .map(
        ([title, keys], i) =>
          `<details ${i === 0 ? 'open' : ''}><summary>${ic(['Settings2', 'Hammer', 'FolderOpen', 'Info'][i])}${title}</summary>${keys.map((k) => `<label class="field"><span>${labels[k] || k}<small>${k}</small></span>${control(k, (i === 3 ? 'versioninfo/' : 'project/') + k)}</label>`).join('')}</details>`,
      )
      .join('')}
 <details><summary>${ic('Files')}项目单元</summary><table><thead><tr><th>文件</th><th>分组</th><th>编译</th><th>C++</th><th>链接</th><th>优先级</th></tr></thead><tbody>${proj.units.map((path, i) => `<tr><td>${esc(base(path))}</td>${['folder', 'compile', 'compilecpp', 'link', 'priority'].map((k) => `<td>${control(k, 'unit' + (i + 1) + '/' + k)}</td>`).join('')}</tr>`).join('')}</tbody></table></details></div><div class="end"><button class="primary" id="saveprops">保存项目</button></div></div>`,
  )
  const icon = $('[data-prop="project/icon"]', el)
  const gallery = document.createElement('div')
  gallery.className = 'iconShelf'
  gallery.hidden = true
  icon.closest('label').after(gallery)
  let bundled = ''
  icon.oninput = () => {
    bundled = ''
    gallery.hidden = true
  }
  $('#pickIcon').onclick = async (e) => {
    e.preventDefault()
    const chosen = await pick()
    if (!chosen) return
    if (ext(chosen) !== 'ico') return toast('请选择 ICO 图标', true)
    icon.value = chosen
    icon.oninput()
  }
  $('#gallery').onclick = async (e) => {
    e.preventDefault()
    gallery.hidden = !gallery.hidden
    if (!gallery.childElementCount) {
      const { icons } = await import('./gallery')
      for (const [name, url] of icons) {
        const b = document.createElement('button')
        b.title = name
        const image = new Image(28, 28)
        image.src = url
        image.alt = name
        b.append(image)
        b.onclick = () => {
          bundled = name
          icon.value = 'SuperDev-' + name
          gallery.hidden = true
        }
        gallery.append(b)
      }
    }
  }
  $('#saveprops').onclick = async () => {
    if (bundled) {
      let filename = 'SuperDev-' + bundled
      const names = new Set((await api('list', { path: proj.root })).map((v) => v.name.toLowerCase()))
      for (let n = 1; names.has(filename.toLowerCase()); n++) filename = 'SuperDev-' + n + '-' + bundled
      await api('copy', { path: ctx.home + '/Icons/' + bundled, dest: proj.root + '/' + filename })
      icon.value = filename
      bundled = ''
    }
    let edits = {}
    $$('[data-prop]', el).forEach((input) => {
      const v = input.type === 'checkbox' ? String(+input.checked) : input.value
      if (v !== (proj.fields[input.dataset.prop] ?? '')) edits[input.dataset.prop] = v
    })
    await updateProject(edits)
    dismiss()
    toast('项目已保存')
  }
}
async function luogu() {
  let pid = '',
    page = 1,
    keyword = '',
    version = 0
  await special('洛谷', 'GraduationCap', async (node) => {
    node.innerHTML = `<div class="problembar"><button id="problemList">${ic('BookOpen')}题库</button><input id="pid" placeholder="题号或关键词"><button class="primary" id="fetch">${ic('Download', 16)}搜索</button><div class="grow"></div><button id="site">${ic('Globe')}原题</button><button id="discuss">${ic('GitPullRequest')}社区</button><button id="submit">${ic('ClipboardPaste')}复制并提交</button></div><div class="problem scroller"><div class="paper"></div></div>`
    const paper = $('.paper', node),
      entry = $('#pid', node)
    const website = (url) => api('website', { url: 'https://www.luogu.com.cn/' + url })
    $('#site', node).onclick = () => website('problem/' + pid)
    $('#discuss', node).onclick = () => website('discuss')
    $('#submit', node).onclick = async () => {
      const files = all().filter((d) => !d.special)
      if (!files.length) return toast('请先打开待提交的源文件')
      const el = dialog(
        '选择提交文件',
        'ClipboardPaste',
        `<div class="pad"><p>将复制代码并打开洛谷内嵌窗口。请在官网粘贴、选择语言并确认提交。</p>${files.map((d) => `<button class="treeRow" data-submit="${d.id}">${fileIcon(d.name)}${esc(d.name)}</button>`).join('')}</div>`,
        'small',
      )
      $$('[data-submit]', el).forEach(
        (b) =>
          (b.onclick = async () => {
            await navigator.clipboard.writeText(files.find((f) => f.id === +b.dataset.submit).text)
            dismiss()
            website('problem/' + pid + '#submit')
          }),
      )
    }
    const setMode = (detail) => {
      $('#submit', node).hidden = $('#site', node).hidden = !detail
      paper.parentElement.scrollTop = 0
    }
    const listing = async () => {
      const request = ++version
      setMode(false)
      pid = ''
      entry.value = keyword
      paper.innerHTML = '<div class="loading">正在加载洛谷题库…</div>'
      try {
        const { rows, count, perPage } = await api('problemList', { page, keyword })
        if (request !== version || !paper.isConnected) return
        const levels = [
          '暂无评定',
          '入门',
          '普及−',
          '普及 / 提高−',
          '普及+ / 提高',
          '提高+ / 省选−',
          '省选 / NOI−',
          'NOI / NOI+ / CTSC',
        ]
        const total = Math.max(1, Math.ceil(count / (perPage || 50)))
        paper.innerHTML = `<div class="catalogHead"><h1>洛谷题库</h1><small>${esc(count)} 题</small><div class="grow"></div><button id="prevPage" ${page <= 1 ? 'disabled' : ''} aria-label="上一页">${ic('ChevronLeft')}</button>${page} / ${total}<button id="nextPage" ${page >= total ? 'disabled' : ''} aria-label="下一页">${ic('ChevronRight')}</button></div>
        <div class="problemItem"><span>题号</span><span>题目</span><span>难度</span><span>通过率</span></div>${rows.map((item) => `<button class="problemItem" data-pid="${esc(item.pid)}"><b>${esc(item.pid)}</b><span>${esc(item.name)}</span><span>${esc(levels[item.difficulty] || '—')}</span><span>${item.submitted ? ((item.accepted * 100) / item.submitted).toFixed(1) + '%' : '—'}</span></button>`).join('') || '<p>没有匹配的题目，请更换关键词。</p>'}`
        $('#prevPage', paper).onclick = () => {
          page--
          listing()
        }
        $('#nextPage', paper).onclick = () => {
          page++
          listing()
        }
        for (const b of $$('[data-pid]', paper))
          b.onclick = () => {
            entry.value = b.dataset.pid
            fetch()
          }
      } catch (e) {
        if (request === version) paper.textContent = '题库加载失败，请点击题库重试。 ' + String(e)
      }
    }
    $('#problemList', node).onclick = listing
    const fetch = async () => {
      const query = entry.value.trim()
      if (!/^[a-z]+\d+[\w]*$/i.test(query)) {
        keyword = query
        page = 1
        return listing()
      }
      const request = ++version
      setMode(true)
      pid = query.toUpperCase()
      if (!/^[A-Z0-9_]+$/.test(pid)) return toast('请输入题号', true)
      paper.innerHTML = '<div class="loading">正在获取 ' + esc(pid) + '…</div>'
      try {
        const requested = pid
        const [data, { render }] = await Promise.all([api('luogu', { id: pid }), import('./reader')])
        if (request !== version || requested !== pid || !paper.isConnected) return
        p.pid = pid
        persist()
        const text = data.content || {}
        paper.innerHTML = `<span class="badge">${esc(data.pid)}</span><h1>${esc(data.name)}</h1><div class="metadata">${ic('CheckCircle2')} ${esc(data.totalAccepted)} 次通过　 ${ic('ScrollText')} ${esc(data.totalSubmit)} 次提交</div>`
        for (let [key, title] of Object.entries({
          background: '背景',
          description: '题目描述',
          formatI: '输入格式',
          formatO: '输出格式',
          samples: '测试样例',
          hint: '说明与提示',
        })) {
          if (key === 'samples') {
            if (data.samples?.length)
              paper.insertAdjacentHTML(
                'beforeend',
                `<h2>测试样例</h2>${data.samples.map(([a, b], i) => `<div class="samplePair"><div><b>输入 ${i + 1}</b><pre>${esc(a)}</pre></div><div><b>输出 ${i + 1}</b><pre>${esc(b)}</pre></div></div>`).join('')}<button id="useSample" class="soft">${ic('TestTube2')}导入样例测试</button>`,
              )
          } else if (text[key]) {
            paper.insertAdjacentHTML('beforeend', `<h2>${title}</h2>`)
            render(paper, text[key])
          }
        }
        const load = $('#useSample', paper)
        if (load) {
          importSamples(data.samples)
          load.onclick = () => {
            importSamples(data.samples)
            showPanel('sample')
          }
        }
      } catch (e) {
        if (request === version) paper.textContent = String(e)
      }
    }
    $('#fetch', node).onclick = fetch
    entry.onkeydown = (e) => {
      if (e.key === 'Enter') fetch()
    }
    await listing()
  })
}
function importSamples(pairs) {
  const c = $('#cases')
  c.innerHTML = pairs.map((_, i) => `<option value="${i}">样例 ${i + 1}</option>`).join('')
  c.onchange = () => {
    let [a, b] = pairs[+c.value]
    $('#stdin').value = a
    $('#expected').value = b
  }
  c.onchange()
}

const terms = {}
let generation = 0,
  busy = false,
  aborted = false
const pty = (id, op, a = {}) => invoke('terminal', { id, op, a })
const sendTerm = (id, data) => (native && terms[id]?.running ? pty(id, 'write', { data }) : null)
if (native) {
  listen('pty', ({ payload: q }) => {
    let t = terms[q.id]
    if (!t || q.generation !== t.generation) return
    const bytes = new Uint8Array(q.data)
    t.term.write(bytes)
    if (t.debug) {
      t.debugText = (t.debugText + t.decoder.decode(bytes, { stream: true })).slice(-12000)
      let clean = t.debugText.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, '')
      if (clean.includes('(gdb)')) {
        const loc = [...clean.matchAll(/ at (.+):(\d+)\r?\n/g)].at(-1)
        if (loc) {
          const file = loc[1].replaceAll('\\', '/')
          open(file.includes('/') ? file : (proj?.root || dir(active()?.path)) + '/' + file).then(() =>
            view()?.go(+loc[2]),
          )
        }
        const locals = $('#locals')
        if (locals)
          locals.innerHTML = clean
            .split(/\r?\n/)
            .filter((l) => l.includes(' = '))
            .slice(-14)
            .map((s) => `<div class="var">${esc(s)}</div>`)
            .join('')
        t.debugText = ''
      }
    }
  })
  listen('ended', ({ payload: q }) => {
    let t = terms[q.id]
    if (!t || q.generation !== t.generation) return
    t.running = false
    if (q.id === 'run') $('#serverLink')?.remove()
    t.term.writeln(`\r\n\x1b[${q.code ? '31' : '90'}m进程已结束 · 退出码 ${q.code}\x1b[0m`)
  })
}
let shellIndex = 0,
  lastShell
const shells = new Map()
function shellBar() {
  const bar = $('#terminalTabs')
  bar.hidden = !shells.has(currentPanel)
  bar.innerHTML =
    [...shells]
      .map(
        ([id, x]) =>
          `<div class="shellTab ${id === currentPanel ? 'active' : ''}"><button data-term="${id}">${ic('SquareTerminal', 14)} ${esc(base(x.tool))} · ${x.index}</button><button title="关闭终端" data-end="${id}">${ic('X', 13)}</button></div>`,
      )
      .join('') + btn('newShell')
  $$('[data-term]', bar).forEach((b) => (b.onclick = () => showPanel(b.dataset.term)))
  $$('[data-end]', bar).forEach(
    (b) =>
      (b.onclick = async () => {
        const id = b.dataset.end,
          t = terms[id]
        if (t?.running) {
          if (!(await ask('关闭终端？', null, '该标签中的程序将停止。'))) return
          await pty(id, 'stop')
        }
        t?.resize.disconnect()
        t?.term.dispose()
        delete terms[id]
        shells.delete(id)
        $('#' + id)?.remove()
        if (lastShell === id) lastShell = [...shells.keys()].at(-1)
        if (id === currentPanel) {
          if (lastShell) return showPanel(lastShell)
          currentPanel = 'run'
          $('#bottom').hidden = true
        }
        shellBar()
      }),
  )
  $('.shellTab.active', bar)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
async function showPanel(id) {
  if (id === 'shell' || id === 'newShell') {
    const cwd = root || dataRoot
    const profile = terminalPlan(p, cwd)
    if (profile.external) return api('external', { ...profile, cwd, bin: dir(p.compiler) })
    if (id === 'shell' && lastShell && shells.get(lastShell).key === JSON.stringify(profile)) id = lastShell
    else {
      id = 'shell' + ++shellIndex
      shells.set(id, { ...profile, key: JSON.stringify(profile), cwd, index: shellIndex })
      const node = document.createElement('div')
      node.id = id
      node.className = 'panel console'
      $('#terminalTabs').after(node)
    }
  }
  const profile = shells.get(id)
  if (profile) lastShell = id
  $('#bottom').hidden = false
  currentPanel = id
  $$('.panel').forEach((e) => (e.hidden = e.id !== id))
  $$('[data-panel]').forEach((b) =>
    b.classList.toggle('active', b.dataset.panel === (profile ? 'shell' : id)),
  )
  shellBar()
  if (id === 'run' || profile) {
    if (!terms[id]) {
      const { create } = await import('./console')
      if (!$('#' + id)) return
      terms[id] ??= create(
        $('#' + id),
        p,
        (data) => sendTerm(id, data),
        (size) => {
          if (native && terms[id]?.running) pty(id, 'resize', size)
        },
      )
    }
    const t = terms[id]
    if (currentPanel === id) {
      t.fit.fit()
      t.term.focus()
    }
    if (profile && !t.running && native) await launch(id, profile.tool, profile.args, profile.cwd)
    return t
  }
}
async function launch(id, tool, args, cwd, debug = false) {
  if (id === 'run') $('#serverLink')?.remove()
  const t = terms[id]
  t.generation = ++generation
  t.running = true
  t.debug = debug
  t.debugText = ''
  t.decoder = new TextDecoder()
  t.term.reset()
  t.term.writeln(`\x1b[94m❯\x1b[0m ${base(tool)} ${args.map((a) => base(a)).join(' ')}`)
  try {
    await pty(id, 'start', {
      tool,
      args,
      cwd,
      bin: dir(p.compiler),
      generation: t.generation,
      cols: t.term.cols,
      rows: t.term.rows,
    })
  } catch (e) {
    t.running = false
    throw e
  }
  t.term.focus()
}
function log(text) {
  $('#log').textContent = text
  showPanel('log')
}
function diagnostics(output) {
  const body = $('#problems')
  body.replaceChildren()
  for (let m of output.matchAll(/^(.+?):(\d+):(\d+):\s*(.*)$/gm)) {
    let b = document.createElement('button')
    b.className = 'treeRow'
    b.innerHTML = ic('TriangleAlert', 15, 'error') + esc(base(m[1]) + ':' + m[2] + ' · ' + m[4])
    b.onclick = async () => {
      await open(m[1].replaceAll('\\', '/'))
      view()?.go(+m[2], +m[3])
    }
    body.append(b)
  }
  $('[data-panel=problems]').title = '诊断 ' + body.children.length
}
$('#clear').onclick = () => {
  if (terms[currentPanel]) terms[currentPanel].term.clear()
  else if (['log', 'problems'].includes(currentPanel)) $('#' + currentPanel).replaceChildren()
}
$('#maximize').onclick = () => $('#bottom').classList.toggle('max')
async function saveAll() {
  for (let d of all()) if (d.dirty && !(await save(d))) return false
  return true
}
async function cmake(configure) {
  if (busy) return toast('正在构建')
  if (!root) return toast('请先打开含 CMakeLists.txt 的工程目录')
  const cl = isCl(p.compiler) ? p.compiler : ''
  const dest = root + '/.superdev/' + (cl ? 'cmake-msvc' : 'cmake')
  const args = configure ? ['-S', root, '-B', dest] : ['--build', dest, '--parallel']
  if (configure && p.compiler) {
    if (navigator.userAgent.includes('Windows') && /g\+\+\.exe$/i.test(p.compiler))
      args.push('-G', 'MinGW Makefiles')
    if (cl) args.push('-G', 'NMake Makefiles')
    args.push('-DCMAKE_CXX_COMPILER=' + p.compiler)
  }
  if (!(await ask('信任并执行 CMake 工程？', null, root + '\n构建脚本可以执行本机命令。输出目录为 ' + dest)))
    return
  for (let d of all()) if (d.dirty && d.path?.startsWith(root + '/') && !(await save(d))) return
  busy = true
  try {
    const heading = '❯ cmake ' + args.join(' ') + '\n'
    log(heading)
    let r = await api('exec', { tool: p.cmake, args, cwd: root, msvc: cl, bin: dir(p.compiler) })
    log(heading + r.out + r.error + (r.code ? '\n构建命令失败' : '\n✓ 完成'))
    diagnostics(r.out + r.error)
  } finally {
    busy = false
  }
}
async function projectPython(force = false) {
  if (!workspace?.requirements) return p.python
  const env = root + '/.superdev/venv',
    python = env + (navigator.userAgent.includes('Windows') ? '/Scripts/python.exe' : '/bin/python')
  const ready = await api('exists', { path: python })
  if (!force && workspace.pythonTool) return workspace.pythonTool
  const answer = await ask(
    'Python 项目依赖',
    null,
    '发现 ' +
      workspace.requirements +
      '。将通过 pip 在 .superdev/venv 内安装依赖，安装包可能执行代码。请仅安装受信任的项目。',
    [
      ['install', '安装依赖'],
      ['skip', ready ? '使用已有环境' : '仅运行'],
      ['cancel', '取消'],
    ],
  )
  if (!answer) return
  if (answer === 'skip') return (workspace.pythonTool = ready ? python : p.python)
  const steps = ready ? [] : [[p.python, ['-m', 'venv', env]]]
  steps.push([python, ['-m', 'pip', 'install', '-r', workspace.requirements]])
  let output = ''
  for (const [tool, args] of steps) {
    output += '❯ ' + base(tool) + ' ' + args.join(' ') + '\n'
    log(output)
    const r = await exec(tool, args, root)
    output += r.out + r.error
    log(output)
    if (r.code) throw Error('依赖安装失败，请查看输出')
  }
  return (workspace.pythonTool = python)
}
async function serve(d) {
  if (d && (!d.path || d.dirty) && !(await save(d))) return
  const cwd = workspace?.kind === 'web' && (!d || d.path?.startsWith(root + '/')) ? root : dir(d?.path)
  const page = d && /\.html?$/i.test(d.name) ? d.path.slice(cwd.length + 1) : workspace?.html
  if (!page) return toast('请先打开 HTML 文件')
  for (const f of all()) if (f.dirty && f.path?.startsWith(cwd + '/') && !(await save(f))) return
  if (terms.run?.running) await pty('run', 'stop')
  const port = String(await api('port'))
  const url = 'http://127.0.0.1:' + port + '/' + page.split('/').map(encodeURIComponent).join('/')
  await showPanel('run')
  await launch('run', p.python, ['-I', '-u', '-m', 'http.server', port, '--bind', '127.0.0.1'], cwd)
  terms.run.term.writeln('\r\n\x1b[96m' + url + '\x1b[0m')
  const link = document.createElement('button')
  link.id = 'serverLink'
  link.textContent = '打开网页 ↗'
  link.title = url
  link.onclick = () => api('localWeb', { url })
  $('#clear').before(link)
}
async function build(mode) {
  if (busy) return toast('正在构建')
  let d = active()
  if (d?.special || !d)
    d = all().find((x) => !x.special && (!workspace?.file || x.path?.startsWith(root + '/')))
  if (!d && !proj && !workspace?.file) return toast('请先打开代码文件')
  const kind = runKind(workspace, d)
  if (kind === 'markdown') return preview(d)
  if (kind === 'web') return serve(d)
  if (kind === 'python' && ext(d?.name) !== 'py') {
    if (!workspace?.python) return projectPython(true)
    await open(root + '/' + workspace.python)
    d = active()
  }
  const suffix = ext(d?.name),
    script = kind === 'python' || kind === 'js'
  const projectBuild = ['cmake', 'make', 'sln'].includes(kind)
  if (projectBuild || (proj && !script)) {
    for (const file of all())
      if (
        file.dirty &&
        (proj?.units.includes(file.path) || (projectBuild && file.path?.startsWith(root + '/'))) &&
        !(await save(file))
      )
        return
  } else if (d && (d.dirty || !d.path) && !(await save(d))) return
  const cwd = projectBuild ? root : script ? dir(d.path) : proj?.root || dir(d.path)
  if (!script && !projectBuild && !p.compiler) return setup(1)
  if (terms.run?.running) await pty('run', 'stop')
  busy = true
  aborted = false
  const run = $('.mainRun')
  run.disabled = true
  try {
    let tool,
      args = [],
      messages = ''
    if (projectBuild) {
      if (mode === 'debug' && (kind === 'sln' || (kind === 'cmake' && isCl(p.compiler))))
        throw Error('MSVC 调试请使用 Visual Studio')
      tool = await buildProject({
        ws: workspace,
        root,
        mode,
        p,
        api,
        exec,
        ask,
        log,
        diagnostics,
        read,
        pick,
        choice,
        aborted: () => aborted,
      })
      if (!tool || aborted) return
    } else if (script) {
      tool = suffix === 'py' ? (d.path.startsWith(root + '/') ? await projectPython() : p.python) : p.node
      if (!tool) return
      args = suffix === 'py' ? ['-u', d.path] : [d.path]
      if (mode === 'build') {
        args = suffix === 'py' ? ['-m', 'py_compile', d.path] : ['--check', d.path]
        let r = await exec(tool, args, cwd)
        log(r.out + r.error + (r.code ? '' : '语法检查通过'))
        return
      }
    } else if (isCl(p.compiler)) {
      if (proj) throw Error('Dev-C++ 项目需要 GCC 或 Clang。MSVC 支持独立源文件、CMake 和解决方案。')
      if (mode === 'debug') throw Error('MSVC 调试请使用 Visual Studio')
      tool = d.path.replace(/\.[^.]+$/, '') + '.exe'
      if (!/\.(cpp|cc|cxx|c)$/i.test(d.path)) throw Error('请选择 C/C++ 源文件')
      if (mode !== 'run') {
        log('正在使用 MSVC 编译…')
        const result = await api('exec', {
          tool: p.compiler,
          args: msvcArgs(d.path, tool, p),
          msvc: p.compiler,
          cwd,
        })
        log(result.out + result.error)
        if (result.code) throw Error('MSVC 编译失败，请检查 C++ 工具集与 Windows SDK')
        if (mode === 'build' || aborted) return
      }
    } else {
      const target = proj?.file || d.path
      if (
        proj &&
        Object.entries(proj.fields).some(
          ([k, v]) => /(usecustommakefile|overridebuildcmd)$/.test(k) && v === '1',
        ) &&
        !(await ask('执行项目自定义命令？', null, '请只在信任项目来源时运行。'))
      )
        return
      const plan = await api('project', {
        args: ['build', target, p.compiler, p.std, mode, p.codec, p.cstd, p.flags, p.cflags, p.link],
      })
      if (mode !== 'run') {
        $('#problems').replaceChildren()
        for (let step of plan.steps) {
          if (aborted) return
          messages += `❯ ${base(step.tool)} ${step.args.join(' ')}\n`
          log(messages)
          let r = await exec(step.tool, step.args, cwd)
          messages += r.out + r.error
          diagnostics(messages)
          if (r.code) {
            log(messages)
            return toast('编译失败，请查看输出与问题面板', true)
          }
        }
        if (aborted) return
        messages += '✓ 构建完成\n'
        log(messages)
        if (mode === 'build' || !plan.output || ['2', '3'].includes(plan.fields['project/type'])) return
      }
      tool = plan.output
      args = plan.arguments
    }
    if (mode === 'sample') {
      showPanel('sample')
      $('#actual').textContent = '正在运行…'
      let r = await invoke('test_case', { tool, args, cwd, bin: dir(p.compiler), input: $('#stdin').value })
      let passed = !r.code && r.out.trim().replaceAll('\r\n', '\n') === $('#expected').value.trim()
      $('#actual').textContent = (passed ? '✓ 样例通过' : '× 未通过') + '\n' + r.out + r.error
      $('#actual').className = passed ? 'success' : 'error'
      return
    }
    if (mode === 'debug') {
      renderSide('debug')
      $('aside').hidden = false
      if (suffix === 'py') args = ['-m', 'pdb', ...[...d.points].flatMap((n) => ['-c', 'break ' + n]), d.path]
      else if (script) throw Error('JavaScript 暂不支持断点调试')
      else {
        let points = all()
          .filter((x) => x.path)
          .flatMap((x) => [...x.points].map((n) => `break '${x.path}':${n}`))
        let cmd = [
          'set pagination off',
          'set confirm off',
          'file "' + tool + '"',
          ...points,
          points.length ? 'run' : 'start',
          'info locals',
        ]
        const file = '.superdev/debug-web.gdb'
        await api('ensureDebugDir', { path: cwd })
        await api('save', { path: cwd + '/' + file, text: cmd.join('\n') + '\n' })
        tool = ctx.tools.find((t) => dir(t) === dir(p.compiler) && /^gdb(\.exe)?$/.test(base(t))) || p.gdb
        args = ['-q', '-x', file]
      }
    }
    if (mode === 'external' || (mode === 'go' && p.external)) {
      if (!navigator.userAgent.includes('Windows')) throw Error('独立终端目前仅支持 Windows')
      return await api('external', { ...terminalPlan(p, cwd, { tool, args }), cwd, bin: dir(p.compiler) })
    }
    await showPanel('run')
    await launch('run', tool, args, cwd, mode === 'debug')
  } finally {
    run.disabled = false
    busy = false
  }
}
async function preview(d = active()) {
  if (!d || !['md', 'markdown', 'html', 'htm'].includes(ext(d.name)))
    return toast('请打开 Markdown 或 HTML 文件')
  const markdown = ['md', 'markdown'].includes(ext(d.name))
  let i = sets.findIndex((g) => g.docs.includes(d)),
    to = 1 - i
  let found = all().find((x) => x.preview === d.id)
  const render = async (node) => {
    node.innerHTML = `<div class="crumb">${ic('Globe')} ${esc(d.name)}<div class="grow"></div>实时预览<button title="刷新预览">${ic('RefreshCw')}</button></div><iframe sandbox="" referrerpolicy="no-referrer" title="预览"></iframe>`
    const frame = $('iframe', node)
    const page = document.createElement('article')
    if (markdown) {
      page.className = 'paper markdown scroller'
      frame.replaceWith(page)
    }
    const refresh = async () => {
      if (markdown) {
        const { render } = await import('./reader')
        const { highlightFences } = await code()
        page.replaceChildren()
        render(page, d.text, highlightFences)
        return
      }
      let html = d.text
      if (d.path) {
        for (let [full, url] of html.matchAll(/<link\b[^>]*href=["']([^"']+\.css)["'][^>]*>/gi)) {
          if (!/^[\w./ -]+$/.test(url) || url.includes('..') || url.startsWith('/')) continue
          try {
            const path = dir(d.path) + '/' + url
            let css = all().find((x) => x.path === path)?.text ?? (await read(path)).text
            html = html.replace(full, '<style>' + css + '</style>')
          } catch {}
        }
      }
      frame.srcdoc = html
    }
    let timer
    all().find((x) => x.preview === d.id).update = () => {
      clearTimeout(timer)
      timer = setTimeout(refresh, 220)
    }
    $('button', node).onclick = refresh
    refresh()
  }
  if (found) return focusSource(found)
  sets[to].empty = true
  await add({ name: '预览 · ' + d.name, special: true, icon: 'Globe', preview: d.id, render }, to)
  focus(i)
}
function palette() {
  let el = dialog(
    '命令面板',
    'Command',
    '<div class="pad"><input id="command" placeholder="搜索命令或快捷键"><div id="commands" class="scroller"></div></div>',
    'palette',
  )
  const entry = $('#command')
  function update() {
    const query = entry.value.toLowerCase()
    $('#commands').innerHTML = Object.entries(actions)
      .filter(
        ([k, a]) =>
          !['stage', 'unstage', 'rename', 'remove', 'copyPath'].includes(k) &&
          (a[1] + shortcut(k) + k).toLowerCase().includes(query),
      )
      .map(
        ([k, [ico, name]]) =>
          `<button class="treeRow" data-cmd="${k}">${ic(ico)}${name}<div class="grow"></div><kbd>${esc(shortcut(k))}</kbd></button>`,
      )
      .join('')
    $$('[data-cmd]', el).forEach(
      (b) =>
        (b.onclick = () => {
          dismiss()
          dispatch(b.dataset.cmd)
        }),
    )
  }
  entry.oninput = update
  entry.onkeydown = (e) => {
    if (e.key === 'Enter') $('[data-cmd]', el)?.click()
  }
  update()
  entry.focus()
}
async function assistant(d) {
  if (!d || d.special) return toast('请先选择源文件')
  const source = d.text
  const task = await ask(
    'AI 代码修改',
    '',
    '输入修改要求，确认后会把 ' +
      d.name +
      ' 的全文与要求发送给 ' +
      p.endpoint +
      '（' +
      p.model +
      '）。请勿发送密钥等敏感信息。',
  )
  if (!task?.trim()) return
  toast('正在生成修改…')
  const result = await requestAI(api, p, { source, task })
  if (!all().includes(d) || source !== d.text) return toast('文件已改变，已丢弃建议')
  const el = dialog(
    '修改预览 · ' + d.name,
    'Sparkles',
    `<div class="pad"><div class="mini tall"></div><div class="end"><button id="reject">取消</button><button class="primary" id="accept">${ic('Check')}应用到编辑器</button></div></div>`,
  )
  const data = {
    name: d.name,
    text: result.replace(/^\x60\x60\x60[^\n]*\n([\s\S]*?)\n\x60\x60\x60\s*$/, '$1'),
  }
  const { create } = await code()
  if (!el.isConnected) return
  settingsView = create($('.mini', el), data, p)
  $('#reject').onclick = dismiss
  $('#accept').onclick = async () => {
    dismiss()
    if (!all().includes(d) || source !== d.text) return toast('文件已改变，未应用')
    await focusSource(d)
    const v = view()
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: data.text } })
  }
}
async function dispatch(id, info = {}) {
  let d = info.doc || active(),
    path = info.path || d?.path,
    v = view()
  if (['explorer', 'search', 'git', 'outline', 'extensions'].includes(id)) {
    $('aside').hidden = false
    return renderSide(id)
  }
  if (['go', 'run', 'build', 'debug', 'sample', 'external'].includes(id)) return build(id)
  if (id === 'configure' || id === 'cmakeBuild') return cmake(id === 'configure')
  switch (id) {
    case 'new': {
      let lang = p.defaultLang
      const el = dialog(
        '新建文件',
        'FilePlus2',
        `<div class="pad"><div class="languages">${Object.keys(p.templates)
          .map(
            (x) =>
              `<button class="soft ${x === lang ? 'active' : ''}" data-new="${x}">${fileIcon('x.' + x)}${{ md: 'Markdown', cpp: 'C++', c: 'C', py: 'Python', js: 'JavaScript', css: 'CSS', html: 'HTML' }[x]}</button>`,
          )
          .join(
            '',
          )}</div><p>初始内容可在「设置 → 默认源」中修改。</p><div class="end">${btn('defaults', true)}<div class="grow"></div><button id="newDefault" class="primary">创建 ${esc(lang.toUpperCase())} 文件</button></div></div>`,
        'small',
      )
      const create = async (lang) => {
        dismiss()
        let doc = await add({ name: `未命名${serial + 1}.${lang}`, text: p.templates[lang], dirty: true })
        if (info.folder) {
          let path = await pick('save', doc.name, info.folder)
          if (path) {
            doc.path = path
            doc.name = base(path)
            await save(doc)
          }
        }
      }
      $$('[data-new]', el).forEach((b) => (b.onclick = () => create(b.dataset.new)))
      $('#newDefault').onclick = () => create(lang)
      $('#newDefault').focus()
      break
    }
    case 'open':
      return open(info.path || (await pick()))
    case 'folder': {
      const path = info.path || (await pick('folder'))
      if (path) return openFolder(path)
      break
    }
    case 'save':
      return save(d)
    case 'saveAs':
      return save(d, true)
    case 'saveAll':
      return saveAll()
    case 'close':
      return closeDoc(d)
    case 'allClose':
      for (let f of all()) {
        await closeDoc(f)
        if (all().includes(f)) break
      }
      break
    case 'move': {
      if (info.path) {
        d = all().find((x) => x.path === info.path)
        if (!d) return open(info.path, 1 - current)
      }
      if (!d) return
      let from = sets.findIndex((g) => g.docs.includes(d))
      if (!from && sets[0].docs.length === 1 && !sets[1].docs.length) return split()
      await moveDoc(d, 1 - from)
      normalize()
      break
    }
    case 'vertical':
    case 'split':
      return split(id === 'vertical')
    case 'preview':
      return preview()
    case 'welcome':
      return special('欢迎使用', 'House', (node) => welcome(node, 0))
    case 'sidebar':
      $('aside').hidden = !$('aside').hidden
      break
    case 'panel':
      if ($('#bottom').hidden) return showPanel(currentPanel)
      $('#bottom').hidden = true
      break
    case 'palette':
      return palette()
    case 'settings':
      return settings()
    case 'defaults':
      return settings('defaults')
    case 'setup':
      return setup()
    case 'tools':
      return tools()
    case 'issues':
      return api('helpLink', { key: 'issues' })
    case 'about':
    case 'updates':
      return (await import('./help')).help(id, { dialog, api, version, actions })
    case 'agent': {
      const refresh = async (doc, text) => {
        if (doc && all().includes(doc) && !doc.dirty) {
          const i = sets.findIndex((g) => g.active === doc)
          if (i >= 0) release(i)
          doc.state = null
          doc.text = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')
          if (i >= 0) await display(i, doc, false)
        }
        tabUI()
        renderSide()
      }
      return (await import('./agent')).agent({ root, api, p, dialog, dismiss, all, active, toast, refresh })
    }
    case 'aiComplete':
      return complete({ v, d, p, ask, toast, api, view })
    case 'aiSettings':
      return settings('assistant')
    case 'assistant':
      return assistant(d)
    case 'luogu':
      return luogu()
    case 'refresh':
      return renderSide()
    case 'newShell':
    case 'shell':
      return showPanel(id)
    case 'stop':
      aborted = true
      if (native) await pty(shells.has(currentPanel) ? currentPanel : 'run', 'stop')
      break
    case 'dependencies':
      return projectPython(true)
    case 'project':
      return newProject()
    case 'props':
      return props()
    case 'add': {
      if (!proj) return props()
      let f = await pick()
      if (f) await updateProject({ '+file': f })
      break
    }
    case 'remove':
      return updateProject({ '-file': path })
    case 'unload':
      proj = null
      workspace = null
      renderSide('explorer')
      footer()
      break
    case 'mkdir': {
      const folder = info.folder || root
      if (!folder) return toast('请先打开文件夹')
      const name = (await ask('新建文件夹', '新建文件夹', folder))?.trim()
      if (!name) return
      if (/[\\/:*?"<>|]/.test(name) || /^\.+$/.test(name)) return toast('文件夹名称无效', true)
      await api('mkdir', { path: folder + '/' + name })
      opened.add(folder)
      await renderSide('explorer')
      $('#folderTree').parentElement.open = true
      return
    }
    case 'deleteFile': {
      if (!path) return
      const file = all().find((f) => f.path === path)
      if (file?.dirty) return toast('请先保存或关闭未保存的文件', true)
      if (
        !(await ask(
          '删除文件？',
          null,
          path + '\n文件将备份到 config/deleted。' + (proj?.units.includes(path) ? '同时从项目移除。' : ''),
          [
            ['yes', '删除'],
            ['cancel', '取消'],
          ],
        ))
      )
        return
      const backup = await api('deleteFile', { path })
      if (file) await closeDoc(file)
      if (proj?.units.includes(path)) await updateProject({ '-file': path })
      p.recent = p.recent.filter((x) => x !== path)
      persist()
      renderSide()
      toast('已备份到 ' + backup)
      return
    }
    case 'rename': {
      if (proj?.units.includes(path)) return toast('项目文件请先从项目中移除再重命名')
      let name = await ask('重命名文件', base(path))
      if (!name || /[\\/]/.test(name)) return
      let dest = dir(path) + '/' + name
      await api('rename', { path, dest })
      let file = all().find((x) => x.path === path)
      if (file) {
        file.name = name
        file.path = dest
        tabUI()
      }
      renderSide()
      break
    }
    case 'reveal':
      return api('reveal', { path: info.folder || dir(path) || root })
    case 'copyPath':
      return navigator.clipboard.writeText(path || root)
    case 'gitFetch':
    case 'gitPull':
    case 'checkout':
    case 'branchNew':
    case 'remoteAdd': {
      if (!root) return toast('请先打开仓库')
      const refresh = async () => {
        for (const doc of all()) {
          if (!doc.path || doc.dirty || !doc.path.startsWith(root + '/')) continue
          if (!(await api('exists', { path: doc.path }))) {
            if (!doc.dirty) await closeDoc(doc)
            continue
          }
          const data = await read(doc.path)
          if (doc.dirty || !all().includes(doc)) continue
          const text = data.text.replaceAll('\r\n', '\n')
          if (doc.text === text && data.crlf === doc.crlf && data.bom === doc.bom) continue
          const i = sets.findIndex((g) => g.active === doc)
          if (i >= 0) release(i)
          Object.assign(doc, data, { text, state: null })
          if (i >= 0) await display(i, doc, false)
        }
        tabUI()
      }
      const { gitAction } = await import('./gitActions')
      return gitAction(id, {
        git,
        ask,
        dialog,
        dismiss,
        dirty: () => all().some((doc) => doc.dirty && doc.path?.startsWith(root + '/')),
        refresh,
        log,
        renderSide,
        root,
        currentRoot: () => root,
      })
    }
    case 'init':
      if (!root) return toast('请先打开文件夹')
      await git('init')
      renderSide('git')
      break
    case 'commit': {
      let text = $('#message')?.value || (await ask('提交已暂存的更改'))
      if (!text) return
      log(await git('commit', '-m', text))
      renderSide('git')
      break
    }
    case 'stage':
    case 'unstage':
      await git(...(id === 'stage' ? ['add'] : ['restore', '--staged']), '--', info.file)
      renderSide('git')
      break
    case 'changes':
      return diffView(
        info.file || '工作区',
        await git(
          'diff',
          '--no-color',
          ...(info.staged ? ['--cached'] : []),
          ...(info.file ? ['--', info.file] : []),
        ),
      )
    case 'copy':
    case 'cut':
    case 'paste':
      if (v) {
        v.focus()
        if (id === 'paste') v.dispatch(v.state.replaceSelection(await navigator.clipboard.readText()))
        else document.execCommand(id)
      }
      break
    case 'goto': {
      let n = await ask('转到行', '1')
      if (n && v) v.go(+n || 1)
      break
    }
    case 'definition':
    case 'implementation':
      return navigate(id === 'implementation')
    case 'format': {
      if (!v || !d) return
      const text = d.text
      const r = await exec(p.format, ['-style=LLVM', '-assume-filename=' + d.name], root, text)
      if (r.code || !r.out) throw Error(r.error || '格式化失败')
      if (text === d.text && view() === v)
        v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: r.out } })
      break
    }
    case 'continue':
    case 'step':
    case 'into':
    case 'out':
      return sendTerm('run', { continue: 'continue', step: 'next', into: 'step', out: 'finish' }[id] + '\r')
    case 'point':
      if (d && v) {
        let n = d.line || 1
        d.points.has(n) ? d.points.delete(n) : d.points.add(n)
        v.configure()
        renderSide('debug')
      }
      break
    default:
      v?.run(id)
  }
}
if (native) {
  const win = getCurrentWindow()
  let closing = false
  await win.onCloseRequested(async (e) => {
    e.preventDefault()
    if (closing) return
    if ($('.dialog[data-prompt]')) $('[data-dismiss]')?.click()
    closing = true
    try {
      for (let d of all()) if (!(await discard(d))) return
      await persist()
      for (let [id, t] of Object.entries(terms)) if (t.running) await pty(id, 'stop')
      await win.destroy()
    } finally {
      closing = false
    }
  })
}
await display(0)
renderSide('explorer')
for (let path of ctx.args) {
  path = path.replaceAll('\\', '/')
  if (await api('isDir', { path })) await openFolder(path)
  else await open(path)
}
if (import.meta.env.MODE === 'integration' && native && ctx.home.endsWith('/StudioTest')) {
  const { smoke } = await import('../tests/native')
  await smoke({ api, ctx, p, open, build, terms, sendTerm, renderSide, luogu, dispatch, active, $ })
} else if (!p.guided) setup()
