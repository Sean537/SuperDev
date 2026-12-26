import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectWorkspace, runKind, solutionInfo, msvcArgs, buildProject } from '../src/workspace.js'
const fixture = [
  'sample.dev',
  'App.sln',
  'CMakeLists.txt',
  'CMakeList.txt',
  'Makefile',
  'Makefile.win',
  'requirements.txt',
  'index.html',
  'main.py',
  'main.cpp',
].map((name) => ({ name }))
test('project preference and contextual run actions', () => {
  const ws = detectWorkspace(fixture)
  assert.equal(ws.kind, 'dev')
  assert.equal(ws.projects.length, 8)
  assert.equal(ws.python, 'main.py')
  for (const [name, kind] of [
    ['Makefile.win', 'make'],
    ['Makefile', 'make'],
    ['CMakeList.txt', 'cmake'],
    ['App.sln', 'sln'],
    ['requirements.txt', 'python'],
    ['index.html', 'web'],
  ]) {
    const other = detectWorkspace(fixture, name)
    assert.equal(runKind(other, null), kind)
    assert.equal(runKind(other, { name: 'README.md' }), 'markdown')
    assert.equal(runKind(other, { name: 'test.py' }), 'python')
  }
  assert.equal(runKind(detectWorkspace(fixture, 'index.html'), { name: 'app.js' }), 'web')
})
test('Visual Studio project names and configuration pairs', () => {
  const { configs, projects } = solutionInfo(
    'Project("{id}") = "demo", "dir\\app.vcxproj", "{p}"\r\nGlobalSection(SolutionConfigurationPlatforms) = preSolution\r\n Debug|x64 = Debug|x64\r\n Release|Any CPU = Release|Any CPU\r\nEndGlobalSection',
  )
  assert.deepEqual(configs, ['Debug|x64', 'Release|Any CPU'])
  assert.deepEqual(projects, [{ title: 'demo', file: 'dir/app.vcxproj' }])
  assert.ok(msvcArgs('source.cpp', 'a.exe', { std: 'gnu++20' }).includes('/std:c++20'))
})
test('build trust, tool arguments and target lookup', async () => {
  for (const name of ['Makefile.win', 'App.sln', 'CMakeLists.txt']) {
    const ws = detectWorkspace(fixture, name),
      calls = []
    const harness = {
      ws,
      root: 'C:/test',
      mode: 'go',
      p: { compiler: '', make: 'make', msbuild: 'msbuild', cmake: 'cmake' },
      log() {},
      diagnostics() {},
      choice: (_, items) => items[0],
      aborted: () => false,
      ask: () => false,
      api: (op, args) => {
        if (op === 'exec') {
          calls.push(args)
          return { code: 0, out: '', error: '' }
        }
        if (op === 'list') return [{ path: 'C:/test/main.exe', name: 'main.exe' }]
        if (op === 'exists') return true
      },
    }
    await buildProject(harness)
    assert.equal(calls.length, 0)
    assert.equal(await buildProject({ ...harness, ask: () => true }), 'C:/test/main.exe')
    assert.equal(calls[0].tool, ws.kind === 'sln' ? 'msbuild' : ws.kind)
    if (ws.kind === 'make') assert.deepEqual(calls[0].args, ['-f', name])
  }
})
