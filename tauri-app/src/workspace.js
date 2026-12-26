import { base, dir, ext } from './icons.js'
export const isCl = (path) => /^cl(\.exe)?$/i.test(base(path))
export function detectWorkspace(entries, selected = '') {
  const files = entries.filter((x) => !x.dir).map((x) => x.name)
  const find = (re) => files.find((f) => re.test(f))
  const candidates = [
    /\.dev$/i,
    /\.sln$/i,
    /^CMakeLists\.txt$/i,
    /^CMakeList\.txt$/i,
    /^Makefile$/i,
    /^Makefile\.win$/i,
    /^requirements\.txt$/i,
    /^index\.html?$/i,
  ]
  const projects = candidates.flatMap((re) => files.filter((f) => re.test(f)))
  const file = files.includes(selected) ? selected : projects[0]
  const kind = !file
    ? ''
    : /\.dev$/i.test(file)
      ? 'dev'
      : /\.sln$/i.test(file)
        ? 'sln'
        : /^cmake/i.test(file)
          ? 'cmake'
          : /^makefile/i.test(file)
            ? 'make'
            : /requirements/i.test(file)
              ? 'python'
              : 'web'
  const python = find(/^main\.py$/i) || find(/^app\.py$/i) || find(/^__main__\.py$/i) || find(/\.py$/i)
  const html = find(/^index\.html?$/i) || find(/\.html?$/i)
  return {
    file,
    kind,
    projects,
    python,
    html,
    requirements: find(/^requirements\.txt$/i),
    source: find(/^main\.(cpp|cc|cxx|c)$/i) || find(/\.(cpp|cc|cxx|c)$/i),
  }
}
export function runKind(ws, d) {
  const type = ext(d?.name)
  if (['md', 'markdown'].includes(type)) return 'markdown'
  if (['htm', 'html'].includes(type) || (ws?.kind === 'web' && ['css', 'js', 'ts', 'vue', ''].includes(type)))
    return 'web'
  if (type === 'py' || (ws?.kind === 'python' && (!d || /^requirements\.txt$/i.test(d.name)))) return 'python'
  if (type === 'js') return 'js'
  if (['cmake', 'make', 'sln'].includes(ws?.kind)) return ws.kind
  return 'native'
}
export function solutionInfo(text) {
  const projects = [
    ...text.matchAll(/^Project\([^\n]+?\)\s*=\s*"([^"]+)",\s*"([^"]+\.(?:vcxproj|csproj|fsproj|vbproj))"/gim),
  ].map((m) => ({ title: m[1], file: m[2].replaceAll('\\', '/') }))
  const section =
    text.match(/GlobalSection\(SolutionConfigurationPlatforms\)[^\n]*\n([\s\S]*?)EndGlobalSection/i)?.[1] ||
    ''
  const configs = section
    .split(/\r?\n/)
    .map((l) => l.split('=')[0].trim())
    .filter((l) => /^[\w .-]+\|[\w .-]+$/.test(l))
  return { projects, configs }
}
export function msvcArgs(path, out, p) {
  const c = ext(path) === 'c'
  const std = c
    ? p.cstd?.includes('11')
      ? 'c11'
      : 'c17'
    : p.std?.includes('17')
      ? 'c++17'
      : p.std?.includes('20')
        ? 'c++20'
        : 'c++latest'
  return ['/nologo', '/utf-8', '/EHsc', '/std:' + std, '/Fo' + out + '.obj', '/Fe' + out, path]
}
export async function buildProject({
  ws,
  root,
  mode,
  p,
  api,
  exec,
  ask,
  log,
  diagnostics,
  read,
  pick,
  choice,
  aborted,
}) {
  const type = ws.kind,
    source = root + '/' + ws.file
  const cmakeRoot = root + '/.superdev/' + (isCl(p.compiler) ? 'cmake-msvc' : 'cmake')
  const [configuration, platform] = (ws.config || 'Debug|x64').split('|')
  const targets = new Set()
  let history = ''
  async function run(tool, args, msvc = '') {
    if (aborted()) throw Error('已停止')
    history += '❯ ' + base(tool) + ' ' + args.join(' ') + '\n'
    log(history)
    const result = await api('exec', { tool, args, cwd: root, bin: dir(p.compiler), msvc })
    history += result.out + result.error + '\n'
    log(history)
    diagnostics(history)
    if (result.code) throw Error('项目构建失败，请查看输出')
    return result.out
  }
  if (mode !== 'run') {
    const alias = type === 'cmake' && /^cmakelist\.txt$/i.test(ws.file)
    if (
      !(await ask(
        '信任并执行项目构建？',
        null,
        source +
          '\n项目构建脚本具有本机执行权限。' +
          (alias ? '\nCMake 需要 CMakeLists.txt，将在根目录新建此文件并引用 CMakeList.txt。' : ''),
      ))
    )
      return
    if (type === 'cmake') {
      if (alias && !(await api('exists', { path: root + '/CMakeLists.txt' })))
        await api('cmakeAlias', { path: root })
      const args = ['-S', root, '-B', cmakeRoot, '-DCMAKE_RUNTIME_OUTPUT_DIRECTORY=' + cmakeRoot + '/bin']
      if (p.compiler && !isCl(p.compiler)) {
        if (navigator.userAgent.includes('Windows') && /g\+\+\.exe$/i.test(p.compiler))
          args.push('-G', 'MinGW Makefiles')
        args.push('-DCMAKE_CXX_COMPILER=' + p.compiler)
      } else if (isCl(p.compiler)) args.push('-G', 'NMake Makefiles', '-DCMAKE_CXX_COMPILER=' + p.compiler)
      const cl = isCl(p.compiler) ? p.compiler : ''
      await run(p.cmake, args, cl)
      await run(p.cmake, ['--build', cmakeRoot, '--parallel'], cl)
    } else if (type === 'sln') {
      const out = await run(p.msbuild, [
        source,
        '/nologo',
        '/m',
        '/t:Build',
        '/p:Configuration=' + configuration,
        '/p:Platform=' + platform,
        '/verbosity:minimal',
      ])
      for (const match of out.matchAll(/->\s+(.+?\.exe)\s*$/gim))
        targets.add(match[1].trim().replaceAll('\\', '/'))
    } else {
      const out = await run(p.make, ['-f', ws.file])
      for (const m of out.matchAll(/(?:^|\s)-o\s+(?:"([^"]+)"|([^\s]+))/gm)) {
        const f = (m[1] || m[2]).replaceAll('\\', '/')
        if (/\.exe$/i.test(f)) targets.add(/^(?:[A-Za-z]:)?\//.test(f) ? f : root + '/' + f)
      }
    }
    log(history + '✓ 构建完成\n')
    if (mode === 'build' || aborted()) return
  }
  if (ws.target && (await api('exists', { path: ws.target }))) return ws.target
  const dirs =
    type === 'cmake'
      ? [cmakeRoot + '/bin', cmakeRoot + '/bin/Debug', cmakeRoot + '/bin/Release', cmakeRoot]
      : type === 'sln'
        ? [root + '/' + platform + '/' + configuration, root + '/' + configuration]
        : [root, root + '/bin', root + '/Debug', root + '/Release']
  if (!targets.size)
    for (const path of dirs) {
      let entries = []
      try {
        entries = await api('list', { path })
      } catch {}
      for (const e of entries) if (!e.dir && /\.exe$/i.test(e.name)) targets.add(e.path)
    }
  const valid = []
  for (const path of targets) if (await api('exists', { path })) valid.push(path)
  if (aborted()) return
  if (!valid.length) {
    if (
      !(await ask('构建目标', null, '未找到可运行的程序。若工程生成了可执行文件，可手动选择。', [
        ['yes', '选择程序'],
        ['cancel', '结束'],
      ]))
    )
      return
    ws.target = await pick('file', '', root)
  } else ws.target = await choice('选择要运行的程序', valid)
  return ws.target
}
