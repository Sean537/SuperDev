export const profiles = ['CMD', 'PowerShell', 'PowerShell 7', 'Windows Terminal', '自定义']
export function terminalPlan(p, cwd, program) {
  const wt = p.terminalProfile === 'Windows Terminal'
  const custom = p.terminalProfile === '自定义'
  const host = { CMD: 'cmd.exe', PowerShell: 'powershell.exe', 'PowerShell 7': 'pwsh.exe' }[p.terminalProfile]
  let tool = host || p.shell,
    args = []
  if (custom) {
    if (!tool?.trim()) throw Error('请在设置中选择自定义终端程序')
    try {
      args = JSON.parse(p.shellArgs || '[]')
    } catch {
      throw Error('启动参数需要填写 JSON 字符串数组')
    }
    if (!Array.isArray(args) || args.some((v) => typeof v !== 'string')) throw Error('启动参数应为字符串数组')
  }
  if (wt) {
    const command = program ? [program.tool, ...program.args] : []
    if (command.some((s) => s.includes(';')) || cwd.includes(';'))
      throw Error('Windows Terminal 会解释分号，请改用内置终端')
    return { external: true, tool: 'wt.exe', args: ['-w', 'new', 'new-tab', '-d', cwd, ...command] }
  }
  if (custom && p.shellExternal) {
    return { external: true, tool, args: program ? [...args, program.tool, ...program.args] : args }
  }
  if (program) return { ...program, external: true }
  return { external: false, tool, args }
}
