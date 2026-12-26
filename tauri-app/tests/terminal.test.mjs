import test from 'node:test'
import assert from 'node:assert/strict'
import { terminalPlan } from '../src/terminalProfile.js'
test('Shell profiles preserve custom arguments and support Windows Terminal', () => {
  const cwd = 'D:/my project',
    program = { tool: cwd + '/a.exe', args: ['hello world'] }
  assert.equal(terminalPlan({ terminalProfile: 'PowerShell' }, cwd).tool, 'powershell.exe')
  assert.equal(terminalPlan({ terminalProfile: 'CMD' }, cwd).external, false)
  const wt = terminalPlan({ terminalProfile: 'Windows Terminal' }, cwd, program)
  assert.deepEqual(wt.args.slice(-3), [cwd, program.tool, 'hello world'])
  assert.throws(() => terminalPlan({ terminalProfile: 'Windows Terminal' }, cwd, { ...program, args: [';'] }))
  const custom = {
    terminalProfile: '自定义',
    shell: 'terminal.exe',
    shellArgs: '["--","two words"]',
    shellExternal: true,
  }
  assert.deepEqual(terminalPlan(custom, cwd, program).args, ['--', 'two words', program.tool, 'hello world'])
  assert.throws(() => terminalPlan({ ...custom, shellArgs: 'invalid' }, cwd))
})
