import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { gitAction } from '../src/gitActions.js'

test('fetch and fast-forward an isolated repository, block switching with unsaved edits', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'Super Dev Git '))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const root = join(tmp, 'local'),
    upstream = join(tmp, 'remote')
  const cmd = (cwd, ...args) =>
    execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: 'pipe',
    })
  cmd(tmp, 'init', '-b', 'trunk', upstream)
  cmd(tmp, '-C', upstream, 'commit', '--allow-empty', '-m', 'start')
  cmd(tmp, 'init', '-b', 'trunk', root)
  const git = (...args) => cmd(root, ...args)
  const answers = ['origin', upstream, 'yes', 'topic', 'topic']
  const context = {
    root,
    currentRoot: () => root,
    git,
    dirty: () => false,
    renderSide() {},
    refresh() {},
    log() {},
    ask: () => answers.shift(),
  }
  await gitAction('remoteAdd', context)
  await gitAction('gitFetch', context)
  git('switch', '-C', 'trunk', '--track', 'origin/trunk')
  writeFileSync(join(upstream, 'demo.txt'), 'demo')
  cmd(upstream, 'add', 'demo.txt')
  cmd(upstream, 'commit', '-m', 'next')
  await gitAction('gitPull', context)
  assert.equal(git('show', 'HEAD:demo.txt'), 'demo')
  await assert.rejects(gitAction('branchNew', { ...context, dirty: () => true }), /保存/)
  await gitAction('branchNew', context)
  assert.equal(git('branch', '--show-current').trim(), 'topic')
})
