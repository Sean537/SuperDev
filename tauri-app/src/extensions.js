import { unzipSync, strFromU8 } from 'fflate'
import { parse } from 'jsoncParser'
import { palettes } from './model.js'
export async function load(file) {
  if (!file || file.size > 64e6) throw Error('扩展文件超过 64 MB')
  let budget = 24e6
  let zip = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) =>
      f.name.startsWith('extension/') &&
      /\.(json|jsonc|code-snippets)$/i.test(f.name) &&
      f.originalSize < 4e6 &&
      (budget -= f.originalSize) > 0,
  })
  const get = (path) => {
    let data = zip['extension/' + path.replace(/^\.\//, '')]
    if (!data) throw Error('找不到扩展资源 ' + path)
    return parse(strFromU8(data))
  }
  const pkg = get('package.json'),
    c = pkg.contributes || {}
  const name = pkg.displayName || pkg.name,
    snippets = [],
    themes = []
  for (let item of c.snippets || []) {
    let source = get(item.path)
    for (let [label, s] of Object.entries(source)) {
      if (!s?.body || !s.prefix) continue
      for (let prefix of [s.prefix].flat()) {
        const ext = {
          cpp: ['cpp', 'hpp', 'h', 'cc', 'cxx'],
          c: ['c', 'h'],
          python: ['py'],
          javascript: ['js', 'jsx'],
          typescript: ['ts', 'tsx'],
        }[item.language] || [item.language || '*']
        let body = [s.body]
          .flat()
          .join('\n')
          .replace(/\$(\d+)/g, (_, n) => '$' + '{' + n + '}')
        snippets.push({ name: label, prefix, body, ext })
      }
    }
  }
  for (let item of c.themes || []) {
    let data = get(item.path),
      vars = data.colors || {},
      palette = [...palettes[item.uiTheme === 'vs' ? 'Xcode Light' : 'VS Code Dark+']]
    const color = (i, v) => {
      if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(v)) palette[i] = v
    }
    ;[
      'editor.background',
      'sideBar.background',
      'list.hoverBackground',
      'panel.border',
      'editor.foreground',
      'descriptionForeground',
      'focusBorder',
      'button.background',
    ].forEach((k, i) => color(i, vars[k]))
    if (Array.isArray(data.tokenColors))
      for (let entry of data.tokenColors) {
        let scope = String(entry.scope || '')
        ;[
          'keyword',
          'string',
          'entity.name.type',
          'constant.numeric',
          'comment',
          'entity.name.function',
        ].forEach((k, i) => {
          if (scope.includes(k)) color(8 + i, entry.settings?.foreground)
        })
      }
    themes.push({ name: item.label || name, colors: palette })
  }
  if (!snippets.length && !themes.length) throw Error('该扩展没有可导入的声明式主题或代码片段')
  return { name, snippets, themes }
}
