import { esc, ic } from './icons'
const openai = 'https://api.openai.com/v1/chat/completions'
export const presets = [
  ['OpenAI · GPT-4.1 mini', 'gpt-4.1-mini', openai],
  ['OpenAI · GPT-4.1', 'gpt-4.1', openai],
  ['OpenAI · GPT-5 mini', 'gpt-5-mini', openai],
  ['DeepSeek · Chat', 'deepseek-chat', 'https://api.deepseek.com/chat/completions'],
  ['DeepSeek · Reasoner', 'deepseek-reasoner', 'https://api.deepseek.com/chat/completions'],
  ['通义千问 · Qwen Plus', 'qwen-plus', 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'],
  [
    '通义千问 · Qwen Coder Plus',
    'qwen-coder-plus',
    'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  ],
  [
    'Google · Gemini 2.5 Flash',
    'gemini-2.5-flash',
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  ],
  ['智谱 · GLM-4.5', 'glm-4.5', 'https://open.bigmodel.cn/api/paas/v4/chat/completions'],
  ['Moonshot · Kimi K2', 'kimi-k2-0905-preview', 'https://api.moonshot.cn/v1/chat/completions'],
  ['本地 Ollama · Qwen2.5 Coder', 'qwen2.5-coder', 'http://127.0.0.1:11434/v1/chat/completions'],
]
const keys = new Map()
export function configureAI(fields, p, field, persist) {
  const selected = presets.findIndex(([, m, u]) => p.model === m && p.endpoint === u)
  fields.innerHTML =
    `<label class="field"><span><b>模型预设</b><small>选择后自动填写接口与模型 ID。</small></span><select id="provider">${presets.map(([name], i) => `<option value="${i}">${name}</option>`).join('')}<option value="-1">自定义源</option></select></label>` +
    field('endpoint', '服务地址', '完整的 Chat Completions 接口地址。') +
    field('model', '模型 ID', '按服务商文档填写，可以修改预设。') +
    `<label class="field"><span><b>API 密钥</b><small>仅本次运行有效，按接口地址分别保存。</small></span><div class="inputbox"><input id="sessionKey" type="password" autocomplete="off" placeholder="可选，或使用环境变量"><button type="button" title="清除本次密钥" id="forgetKey">${ic('Trash2')}</button></div></label>
 <p>密钥不会写入配置。环境变量 SUPERDEV_AI_KEY 只用于 SUPERDEV_AI_URL 指定的地址，默认仅用于 OpenAI。请在发送代码前确认来源与费用。</p>
 <div class="aiGuide"><b>${ic('Sparkles')} 代码补全</b><p>按 Ctrl + Alt + Space 请求光标附近的补全。Tab 接受，Esc 放弃。</p><b>${ic('Files')} 文件 Agent</b><p>在 AI 菜单选择工作区文件，发送任务并审阅每个文件的改动。</p></div>`
  const select = fields.querySelector('#provider'),
    key = fields.querySelector('#sessionKey')
  const endpoint = fields.querySelector('[data-key="endpoint"]'),
    model = fields.querySelector('[data-key="model"]')
  function load() {
    key.value = keys.get(endpoint.value) || ''
  }
  select.value = String(selected)
  load()
  select.onchange = () => {
    const item = presets[+select.value]
    if (item) {
      model.value = p.model = item[1]
      endpoint.value = p.endpoint = item[2]
      persist()
    } else {
      endpoint.focus()
      endpoint.select()
    }
    load()
  }
  endpoint.oninput = () => {
    select.value = '-1'
    load()
  }
  model.oninput = () => (select.value = '-1')
  key.oninput = () => {
    if (key.value.trim()) keys.set(endpoint.value, key.value.trim())
    else keys.delete(endpoint.value)
  }
  fields.querySelector('#forgetKey').onclick = (e) => {
    e.preventDefault()
    keys.delete(endpoint.value)
    load()
  }
}
export function requestAI(api, p, request) {
  const { model, endpoint } = p
  if (!model.trim() || !endpoint.trim()) throw Error('请在 AI 助手设置中填写模型与接口地址')
  return api('suggest', { ...request, model, endpoint, key: keys.get(endpoint) })
}
const approved = new Set()
export async function complete({ v, d, p, ask, toast, api, view }) {
  if (!v || !d) return toast('请先打开代码')
  const selection = v.state.selection.main,
    text = d.text,
    pos = selection.head
  if (!selection.empty) return toast('请把光标移到要补全的位置')
  const scope = JSON.stringify([p.endpoint, p.model])
  if (!approved.has(scope)) {
    if (
      !(await ask(
        '允许本次会话的手动补全？',
        null,
        `使用 ${p.model}，每次手动触发会向 ${p.endpoint} 发送光标前 4000 个字符和之后 1500 个字符。请勿发送敏感内容。`,
      ))
    )
      return
    approved.add(scope)
  }
  v.focus()
  toast('正在请求 AI 补全…')
  const source = JSON.stringify({
    language: d.name.split('.').pop(),
    prefix: text.slice(Math.max(0, pos - 4000), pos),
    suffix: text.slice(pos, pos + 1500),
  })
  const suggestion = await requestAI(api, p, { mode: 'complete', source })
  if (view() !== v || d.text !== text || v.state.selection.main.head !== pos)
    return toast('光标或文件已改变，补全已取消')
  const insert = suggestion
    .replace(/^\x60\x60\x60[^\n]*\n([\s\S]*?)\n\x60\x60\x60\s*$/, '$1')
    .replaceAll('\r\n', '\n')
  if (!insert.trim()) return toast('没有补全建议')
  v.suggest(insert)
  v.focus()
  toast('Tab 接受补全 · Esc 取消')
}
