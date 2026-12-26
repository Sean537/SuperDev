import { ic, esc } from './icons.js'

function selectBranch(rows, dialog, dismiss) {
  return new Promise((resolve) => {
    const el = dialog(
      '签出分支',
      'GitBranch',
      `<div class="pad"><input id="filterBranch" placeholder="筛选本地和远程分支"><div class="branches scroller">${rows.map(({ label, current, remote }, i) => `<button data-ref="${i}" class="treeRow" ${current ? 'disabled' : ''}>${ic(remote ? 'Globe' : 'GitBranch', 16)}<span>${esc(label)}</span><small>${current ? '当前' : remote ? '跟踪' : '本地'}</small></button>`).join('')}</div></div>`,
      'small',
    )
    const finish = (x) => {
      dismiss()
      resolve(x)
    }
    el.dataset.prompt = 'true'
    el.querySelector('[data-dismiss]').onclick = () => finish(null)
    el.onkeydown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        finish(null)
      }
    }
    const input = el.querySelector('input'),
      items = Array.from(el.querySelectorAll('[data-ref]'))
    input.oninput = () =>
      items.forEach((b, i) => (b.hidden = !rows[i].label.toLowerCase().includes(input.value.toLowerCase())))
    items.forEach((b, i) => (b.onclick = () => finish(rows[i])))
    input.focus()
  })
}

export async function gitAction(
  id,
  { git, ask, dialog, dismiss, dirty, refresh, log, renderSide, root, currentRoot },
) {
  let args = []
  if (id === 'gitFetch') args = ['fetch', '--all', '--prune']
  if (id === 'remoteAdd') {
    const name = (await ask('添加远程仓库', 'origin', '远程名称'))?.trim()
    if (!name) return
    if (!/^[\w][\w.-]*$/.test(name)) throw Error('远程名称只支持字母、数字、点、下划线和短横线')
    const url = (
      await ask('仓库地址', '', '填写 HTTPS、SSH 地址或本地路径，请勿在地址中包含访问令牌。')
    )?.trim()
    if (!url) return
    if (/^[-]|[\r\n]|::/.test(url)) throw Error('无效的仓库地址')
    args = ['remote', 'add', name, url]
  }
  if (id === 'branchNew') {
    const name = (await ask('创建并签出分支', '', '基于当前提交创建分支'))?.trim()
    if (!name) return
    await git('check-ref-format', '--branch', name)
    args = ['switch', '-c', name]
  }
  if (id === 'checkout') {
    const raw = await git(
      'for-each-ref',
      '--format=%(refname)%09%(HEAD)%09%(symref)',
      'refs/heads',
      'refs/remotes',
    )
    const rows = raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => {
        const [ref, head, symref] = l.split('\t')
        return {
          ref,
          label: ref.replace(/^refs\/(heads|remotes)\//, ''),
          current: head === '*',
          remote: ref.startsWith('refs/remotes/'),
          symref,
        }
      })
      .filter((x) => !x.symref)
    if (!rows.length) throw Error('没有分支，请先提交或获取远程分支')
    const selected = await selectBranch(rows, dialog, dismiss)
    if (!selected) return
    args = selected.remote ? ['switch', '--track', selected.ref] : ['switch', '--', selected.label]
  }
  if (id === 'gitPull') {
    if (!(await ask('拉取当前分支？', null, '从上游拉取并更新工作目录。若历史分叉，将停止操作。'))) return
    args = ['pull', '--ff-only']
  }
  const updates = ['switch', 'pull'].includes(args[0])
  if (currentRoot() !== root) throw Error('工作目录已变更，请重试')
  if (updates && dirty()) throw Error('请先保存打开的文件，再更新工作目录')
  log('git ' + args[0] + ' …')
  const output = await git(...args)
  if (currentRoot() !== root) return
  log('✓ git ' + args[0] + '\n' + output)
  if (updates) await refresh()
  await renderSide('git')
}
