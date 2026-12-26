import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
import { ic } from './icons.js'
export function pack(p) {
  const { recent, pid, ...prefs } = p
  return zipSync({ 'studio.json': strToU8(JSON.stringify(prefs, null, 2)) })
}
export function unpack(bytes, p) {
  const files = unzipSync(new Uint8Array(bytes), {
    filter: (f) => f.name === 'studio.json' && f.originalSize <= 16000000,
  })
  if (!files['studio.json']) throw Error('压缩包需要包含 studio.json，最大 16 MB')
  const data = JSON.parse(strFromU8(files['studio.json']))
  if (!data?.templates || typeof data.theme !== 'string') throw Error('无效的 Super Dev 配置')
  const result = structuredClone(p)
  for (const k of [
    ...Object.keys(p),
    'external',
    'semantic',
    'shellExternal',
    'keys',
    'msbuild',
    'make',
    'vsConfig',
    'vsPlatform',
  ]) {
    if (!Object.hasOwn(data, k) || k === 'recent' || k === 'pid') continue
    const v = data[k]
    if (typeof p[k] === 'object' || k === 'keys') {
      if (k === 'extensions') {
        if (
          !Array.isArray(v) ||
          !v.every(
            (x) =>
              typeof x.name === 'string' &&
              Array.isArray(x.snippets) &&
              x.snippets.every(
                (s) => typeof s.body === 'string' && typeof s.prefix === 'string' && Array.isArray(s.ext),
              ) &&
              Array.isArray(x.themes) &&
              x.themes.every(
                (t) =>
                  typeof t.name === 'string' &&
                  Array.isArray(t.colors) &&
                  t.colors.length === 14 &&
                  t.colors.every((c) => /^#[a-f\d]{6}([a-f\d]{2})?$/i.test(c)),
              ),
          )
        )
          throw Error('扩展配置格式错误')
      } else if (k === 'compilers') {
        if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw Error('编译器格式错误')
      } else if (
        !v ||
        typeof v !== 'object' ||
        Array.isArray(v) ||
        !Object.values(v).every((x) => typeof x === 'string')
      )
        throw Error('快捷键或默认源格式错误')
    } else if (
      typeof v !==
      (typeof p[k] === 'undefined'
        ? ['semantic', 'external', 'shellExternal'].includes(k)
          ? 'boolean'
          : 'string'
        : typeof p[k])
    )
      throw Error('无效设置 ' + k)
    result[k] = v
  }
  for (const [key, min, max] of [
    ['size', 10, 36],
    ['termSize', 10, 32],
    ['line', 1.2, 2.8],
    ['tab', 1, 12],
  ])
    if (!(result[key] >= min && result[key] <= max)) throw Error('设置超出范围 ' + key)
  if (!Object.hasOwn(result.templates, result.defaultLang)) throw Error('找不到对应的默认源')
  return result
}
let fonts
export async function fontPicker(input, api) {
  const button = document.createElement('button')
  button.title = '选择本机字体'
  button.innerHTML = ic('ChevronDown')
  input.after(button)
  button.onclick = async (e) => {
    e.preventDefault()
    if (document.querySelector('.fontPicker')) return
    const list = document.createElement('div')
    list.className = 'fontPicker'
    list.innerHTML = '<input placeholder="搜索本机字体"><div class="scroller">正在读取系统字体…</div>'
    const r = input.parentElement.getBoundingClientRect()
    list.style.left = r.left + 'px'
    list.style.width = r.width + 'px'
    list.style.top = Math.max(4, Math.min(innerHeight - 320, r.bottom + 4)) + 'px'
    document.body.append(list)
    const controller = new AbortController(),
      options = { capture: true, signal: controller.signal }
    const close = () => {
      controller.abort()
      list.remove()
    }
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!list.contains(e.target)) close()
      },
      options,
    )
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.stopImmediatePropagation()
          close()
        }
      },
      options,
    )
    const search = list.firstElementChild,
      body = list.lastElementChild
    search.focus()
    try {
      fonts ??= await api('fonts')
    } catch {
      fonts = ['Consolas', 'Cascadia Mono', 'Courier New', 'Microsoft YaHei', 'monospace'].filter((n) =>
        document.fonts.check('14px "' + n + '"'),
      )
    }
    if (!list.isConnected) return
    search.oninput = () => {
      body.replaceChildren(
        ...fonts
          .filter((f) => f.toLowerCase().includes(search.value.toLowerCase()))
          .map((f) => {
            const row = document.createElement('button')
            row.textContent = f
            row.style.fontFamily = JSON.stringify(f)
            row.onclick = () => {
              input.value = JSON.stringify(f) + ', monospace'
              input.onchange()
              close()
            }
            return row
          }),
      )
    }
    search.oninput()
  }
}
