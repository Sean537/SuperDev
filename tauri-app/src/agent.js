import { esc, ic, fileIcon } from './icons'
import { requestAI } from './ai'

export async function agent({ root, api, p, dialog, dismiss, all, active, toast, refresh }) {
  if (!root) return toast('请先打开工作区文件夹或项目')
  const file = (mode, name, extra = {}) => api('agent', { root, mode, name, ...extra })
  const pathFor = (name) => root.replace(/\/$/, '') + '/' + name
  const opened = (name) => all().find((d) => d.path?.toLowerCase() === pathFor(name).toLowerCase())
  const el = dialog(
    '文件 Agent',
    'Sparkles',
    `<div class="pad agent">
 <div class="agentTop"><b>${ic('FolderOpen')} ${esc(root)}</b><button data-act="aiSettings">${ic('Settings2')}${esc(p.model)}</button></div>
 <p>勾选最多 12 个文件。点击发送后，会将所选文件的完整内容和任务发送至 ${esc(p.endpoint)}。请先保存更改并排除敏感文件。</p>
 <input class="filter" placeholder="搜索工作区源码与文档"><div class="choices scroller">正在读取文件列表…</div>
 <textarea placeholder="例如，在头文件中声明函数，在源文件中补充实现，并添加单元测试"></textarea>
 <div class="end"><small role="status"></small><div class="grow"></div><button class="primary" id="sendAgent">${ic('Sparkles')}发送并生成预览</button></div></div>`,
    'agentDialog',
  )
  const $ = (s) => el.querySelector(s)
  const choices = $('.choices'),
    status = $('[role=status]'),
    send = $('#sendAgent')
  send.disabled = true
  const names = await file('list')
  if (!el.isConnected) return
  choices.innerHTML =
    names
      .map(
        (name, i) =>
          `<label><input type="checkbox" value="${i}" ${opened(name) && opened(name) === active() ? 'checked' : ''}>${fileIcon(name)}${esc(name)}</label>`,
      )
      .join('') || '没有找到支持的文件。可以填写任务创建文件。'
  const selected = () => [...choices.querySelectorAll(':checked')].map((x) => names[x.value])
  choices.onchange = () => {
    status.textContent = `已选 ${selected().length} / 12 · 列出 ${names.length} 个文件`
    send.disabled = selected().length > 12
  }
  choices.onchange()
  $('.filter').oninput = (e) => {
    for (const row of choices.children)
      row.hidden = !row.innerText.toLowerCase().includes(e.target.value.toLowerCase())
  }
  send.onclick = async () => {
    const task = $('textarea').value.trim()
    if (!task) return toast('请描述任务')
    const before = new Map()
    try {
      send.disabled = true
      const files = selected()
      choices.inert = true
      for (const name of files) {
        if (opened(name)?.dirty) throw Error('请先保存 ' + name)
        const text = await file('read', name)
        if (text === null) throw Error('找不到 ' + name)
        before.set(name, text)
      }
      status.textContent = '正在生成修改…'
      if (!el.isConnected) return
      const answer = await requestAI(api, p, {
        mode: 'agent',
        task,
        source: JSON.stringify(Object.fromEntries(before)),
      })
      const changes = JSON.parse(
        answer.replace(/^\s*\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60\s*$/i, '$1'),
      ).files
      if (!Array.isArray(changes) || changes.length > 16)
        throw Error('模型返回的文件列表格式错误或超出 16 个文件')
      const updated = [],
        seen = new Set()
      for (const { path: name, text } of changes) {
        if (typeof name !== 'string' || typeof text !== 'string' || seen.has(name.toLowerCase()))
          throw Error('返回了重复路径或无效内容')
        seen.add(name.toLowerCase())
        const old = before.get(name) ?? null
        if (old === null && (await file('exists', name))) throw Error('不能更改未选中的文件 ' + name)
        const next =
          (old?.startsWith('\uFEFF') ? '\uFEFF' : '') +
          text.replace(/^\uFEFF/, '').replace(/\r?\n/g, old?.includes('\r\n') ? '\r\n' : '\n')
        if (old !== next) updated.push({ name, old, next })
      }
      if (!el.isConnected) return
      if (!updated.length) {
        status.textContent = '没有需要写入的修改'
        return
      }
      review(updated)
    } catch (e) {
      status.textContent = e.message || String(e)
      toast(e, true)
    } finally {
      send.disabled = false
      choices.inert = false
    }
  }
  function review(changes) {
    $('.agent').innerHTML =
      `<div class="row"><select class="files">${changes.map(({ name, old }, i) => `<option value="${i}">${old === null ? '新增' : '修改'} · ${esc(name)}</option>`).join('')}</select><div class="grow"></div><small>逐项审阅 · 共 ${changes.length} 个文件</small></div>
  <div class="comparison"><div>当前文件<pre></pre></div><div>建议内容<pre></pre></div></div>
  <p>仅写入当前预览的文件。被替换的文件会备份到 config/backups，关闭可放弃剩余建议。</p>
  <div class="end"><small role="status"></small><div class="grow"></div><button id="finish">完成</button><button class="primary" id="applyFile">${ic('Save')}写入此文件</button></div>`
    const files = $('.files'),
      apply = $('#applyFile'),
      [left, right] = el.querySelectorAll('pre')
    const render = () => {
      const item = changes[+files.value]
      left.textContent = item.old ?? '（新文件）'
      right.textContent = item.next
      left.scrollTop = right.scrollTop = 0
      apply.disabled = !!item.applied
      $('[role=status]').textContent = item.applied ? '已写入 ' + item.name : ''
    }
    files.onchange = render
    render()
    $('#finish').onclick = dismiss
    apply.onclick = async () => {
      const item = changes[+files.value]
      const { name, old, next } = item
      const doc = opened(name)
      if (
        doc &&
        (doc.dirty || old === null || doc.text !== old.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n'))
      )
        return toast('编辑器内容与磁盘有冲突，请重新打开文件', true)
      files.disabled = apply.disabled = true
      try {
        await file('write', name, { before: old, text: next })
        item.applied = true
        await refresh(doc, next)
        files.selectedOptions[0].textContent = '✓ ' + name
        render()
      } finally {
        files.disabled = false
        apply.disabled = !!item.applied
      }
    }
  }
}
