import { ic, esc } from './icons'
import { latest } from './versions'
const links = {
  contact: [
    ['profile', 'GitHub', '@Sean537'],
    ['bili', 'Bilibili', '@山地奥斯卡537'],
    ['email', '邮件', 'wushaoquan666@outlook.com'],
    ['site', '个人网站', 'www.ithink537.top'],
  ],
  repos: [
    ['github', 'GitHub', 'https://github.com/Sean537/SuperDev'],
    ['gitee', 'Gitee', 'https://gitee.com/sean537/SuperDev'],
  ],
}
const row = ([id, name, label]) =>
  `<button class="urlRow" data-link="${id}"><b>${name}</b><span>${esc(label)}</span>${ic('ExternalLink', 15)}</button>`
export async function help(id, { dialog, api, version, actions }) {
  const [icon, title] = actions[id]
  const el = dialog(
    title,
    icon,
    `<div class="pad helpContent"><div class="product"><img width="52" src="/mark.svg"><div><h2>Super Dev</h2><small>v${version} · GPL-3.0-only</small></div></div><div id="helpBody"></div></div>`,
    'help',
  )
  const body = el.querySelector('#helpBody')
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-link]')
    if (b) api('helpLink', { key: b.dataset.link })
  })
  if (id === 'about')
    body.innerHTML = `<p>创意无限 · Creative Infinite.</p>
    <h3>作者 · Sean537</h3>${links.contact.map(row).join('')}
    <h3>开源仓库</h3>${links.repos.map(row).join('')}
    <p><small>基于 Rust、Tauri、CodeMirror 和 xterm.js。第三方许可见程序目录的 licenses 文件夹。</small></p>`
  if (id !== 'updates') return
  body.innerHTML = '<p role="status">正在查询 GitHub 和 Gitee 的公开发行版…</p>'
  const results = await Promise.all(
    ['GitHub', 'Gitee'].map(async (source) => {
      try {
        return { source, tags: await api('releases', { source }) }
      } catch (error) {
        return { source, error: String(error) }
      }
    }),
  )
  if (!el.isConnected) return
  const best = latest(results, version)
  const msg = {
    new: '发现新版本 ' + best.tag,
    current: '已查询的发行版中没有更高版本',
    empty: '已查询的仓库暂无正式发行版',
    unrecognized: '未识别到正式版本号',
    error: '更新检查失败，请检查网络后重试',
  }[best.state]
  body.innerHTML = `<h3 role="status">${esc(msg)}</h3>${results.map((r) => row([r.source, r.source, r.error ? '查询失败' : r.tags.length + ' 个正式发行版 · 查看列表']) + (r.error ? ' <small>' + esc(r.error) + '</small>' : '')).join('')}<div class="end"><button class="soft" data-act="updates">${ic('RefreshCw')}重新检查</button>${best.state === 'new' ? '<button class="primary" data-link="' + best.source + '">前往下载</button>' : ''}</div>`
}
