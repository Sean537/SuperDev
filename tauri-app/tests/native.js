// Only imported by the isolated Vite integration build.
export async function smoke({
  api,
  ctx,
  p,
  open,
  build,
  terms,
  sendTerm,
  renderSide,
  luogu,
  dispatch,
  active,
  $,
}) {
  const results = {},
    home = ctx.home,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const note = async (k, v) => {
    results[k] = v
    await api('save', { path: home + '/results.json', text: JSON.stringify(results, null, 2) })
  }
  const until = async (f) => {
    for (let i = 0; i < 80; i++) {
      if (f()) return
      await sleep(150)
    }
    throw Error('timeout ' + f)
  }
  const run = async (k, f) => {
    await note(k, 'started')
    try {
      await note(k, await f())
    } catch (e) {
      await note(k, String(e) + ' ' + ($('#log')?.textContent || '').slice(-360))
    }
  }
  const termText = () => {
    let buffer = terms.run.term.buffer.active
    return Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i).translateToString(true))
      .join('\n')
      .trim()
  }
  await run('project', async () => {
    await dispatch('folder', { path: home })
    return active().name
  })
  await run('explorer', async () => {
    await renderSide('explorer')
    const rightClick = (b) =>
      b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    rightClick($('[data-dir$="/Make Demo"]'))
    $('#popup [data-act=mkdir]').click()
    $('#answer').value = 'temporary'
    $('[data-answer=yes]').click()
    await until(() => $('[data-dir$="/temporary"]'))
    const path = home + '/deletable.txt'
    await api('save', { path, text: 'test' })
    await renderSide('explorer')
    rightClick($('[data-file$="/deletable.txt"]'))
    $('#popup [data-act=deleteFile]').click()
    $('[data-answer=yes]').click()
    await until(() => !$('[data-file$="/deletable.txt"]'))
    if (await api('exists', { path })) throw Error('delete failed')
    return 'ok'
  })
  await run('preferences', async () => {
    const { pack, unpack } = await import('../src/preferences')
    const path = home + '/settings.zip'
    await api('exportPrefs', { path, bytes: Array.from(pack(p)) })
    const data = unpack(await api('importPrefs', { path }), p)
    if (data.theme !== p.theme || !(await api('fonts')).length) throw Error('settings')
    return 'ok'
  })
  await run('gallery', async () => {
    await dispatch('props')
    $('#gallery').click()
    await until(() => document.querySelectorAll('.iconShelf img').length === 28)
    const images = [...document.querySelectorAll('.iconShelf img')]
    await Promise.all(images.map((i) => i.decode().catch(() => {})))
    $('[data-dismiss]').click()
    return images.filter((i) => i.naturalWidth).length
  })
  await run('clangd', async () => {
    const text = 'int multiply(int a,int b){return a*b;}\nint main(){return multiply(2,3);}'
    const options = {
      tool: p.clangd,
      root: home,
      compiler: p.compiler,
      bin: p.compiler.slice(0, -8),
      flags: ['-std=gnu++20'],
    }
    return api('semantic', {
      method: 'definition',
      options,
      path: home + '/main.cpp',
      language: 'cpp',
      text,
      position: { line: 1, character: 20 },
    })
  })
  await run('sample', async () => {
    $('#stdin').value = '19 23\n'
    $('#expected').value = 'sum=42'
    await build('sample')
    return $('#actual').textContent + ' ' + $('#log').textContent.slice(-200)
  })
  await run('F11', async () => {
    await build('go')
    await sleep(600)
    await sendTerm('run', '21 22\r')
    await until(() => !terms.run.running)
    await sleep(250)
    return termText()
  })
  await run('gdb', async () => {
    active().points.add(7)
    await build('debug')
    try {
      await until(() => termText().includes('(gdb)'))
      return termText().slice(-450)
    } finally {
      await sendTerm('run', 'quit\r')
    }
  })
  await run('git', async () => {
    await renderSide('git')
    return document.querySelectorAll('#history svg').length
  })
  await run('python', async () => {
    await open(home + '/ansi.py')
    await build('go')
    await until(() => termText().includes('COLOR'))
    let buffer = terms.run.term.buffer.active,
      fg
    for (let i = 0; i < buffer.length; i++) {
      let l = buffer.getLine(i),
        n = l.translateToString(true).indexOf('COLOR')
      if (n >= 0) fg = l.getCell(n).getFgColor()
    }
    const cursor = buffer.cursorX
    await sendTerm('run', '123\r')
    await until(() => !terms.run.running)
    await sleep(250)
    return { fg, cursor, text: termText() }
  })
  await run('CMake', async () => {
    const answer = async (id) => {
      const operation = dispatch(id)
      await until(() => document.querySelector('[data-answer=yes]'))
      document.querySelector('[data-answer=yes]').click()
      await operation
      return $('#log').textContent.slice(-170)
    }
    return [await answer('configure'), await answer('cmakeBuild')]
  })
  await run('msvc', async () => {
    const cl = p.compilers.find((t) => /\/cl\.exe$/i.test(t))
    if (!cl) return 'not installed'
    const result = await api('exec', {
      tool: cl,
      args: ['/nologo', '/c', 'agent-demo.cpp', '/Foagent.obj'],
      cwd: home,
      msvc: cl,
    })
    return result.code ? result : await api('exists', { path: home + '/agent.obj' })
  })
  await run('preview', async () => {
    await open(home + '/web.html')
    await dispatch('preview')
    let html = $('iframe').srcdoc
    await open(home + '/web.html')
    await build('go')
    await until(() => termText().includes('Serving HTTP'))
    const result = await api('exec', {
      tool: 'curl.exe',
      args: ['--silent', $('#serverLink').title],
      cwd: home,
    })
    await dispatch('stop')
    return [html, result.out]
  })
  await run('luogu', async () => {
    await luogu()
    if (!$('.problemItem[data-pid]')) throw Error($('.paper').textContent)
    $('#pid').value = 'P1001'
    $('#fetch').click()
    await until(() => $('#useSample'))
    return [
      $('.paper').textContent.slice(0, 150),
      $('#cases').innerText,
      document.querySelectorAll('.katex').length,
    ]
  })
  await run('updates', async () => {
    await dispatch('updates')
    const text = $('#helpBody').textContent
    $('[data-dismiss]').click()
    return text
  })
  await run('window', async () => {
    const initial = $('#winMax').title
    $('#winMax').click()
    await until(() => $('#winMax').title !== initial)
    $('#winMax').click()
    await until(() => $('#winMax').title === initial)
    return 'ok'
  })
  await run('powershell', async () => {
    p.terminalProfile = 'PowerShell'
    await dispatch('shell')
    await sleep(650)
    await sendTerm('shell1', 'Write-Output (20+22)\r')
    const shellText = () => {
      const b = terms.shell1.term.buffer.active
      return Array.from({ length: b.length }, (_, i) => b.getLine(i).translateToString(true)).join('\n')
    }
    await until(() => shellText().includes('\n42'))
    p.terminalProfile = 'CMD'
    document
      .querySelector('.xterm-helper-textarea')
      .dispatchEvent(
        new KeyboardEvent('keydown', {
          ctrlKey: true,
          shiftKey: true,
          code: 'Backquote',
          key: '~',
          bubbles: true,
          cancelable: true,
        }),
      )
    await until(() => terms.shell2?.running)
    await sleep(450)
    await sendTerm('shell2', 'echo tab-two\r')
    await until(
      () =>
        terms.shell2.running && terms.shell1.running && document.querySelectorAll('.shellTab').length === 2,
    )
    await sendTerm('shell2', 'exit\r')
    await sendTerm('shell1', 'exit\r')
    return 'ok'
  })
  p.model = 'fixture'
  p.endpoint = 'http://127.0.0.1:15783/v1/chat/completions'
  await run('inline', async () => {
    await open(home + '/agent-demo.cpp')
    const request = dispatch('aiComplete')
    await until(() => $('[data-answer=yes]'))
    $('[data-answer=yes]').click()
    await request
    await until(() => $('.aiGhost'))
    const value = $('.aiGhost').textContent
    $('.focused .cm-content').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', keyCode: 9, bubbles: true, cancelable: true }),
    )
    if (!active().text.startsWith(value)) throw Error('Tab was not accepted')
    await dispatch('undo')
    active().dirty = false
    return value
  })
  await run('agent', async () => {
    await dispatch('agent')
    $('.agent textarea').value = 'Add an answer function and header'
    $('#sendAgent').click()
    await until(() => $('#applyFile') || $('.agent [role=status]').textContent.includes('Error'))
    if (!$('#applyFile')) throw Error($('.agent [role=status]').textContent)
    $('#applyFile').click()
    await until(() => $('.files').selectedOptions[0].textContent.includes('✓'))
    $('.files').value = '1'
    $('.files').onchange()
    $('#applyFile').click()
    await until(() => $('.files').selectedOptions[0].textContent.includes('✓'))
    $('#finish').click()
    return [active().text, (await api('read', { path: home + '/agent-added.hpp' })).text]
  })
  await run('folders', async () => {
    for (const [folder, target] of [
      ['Make', 'demo.exe'],
      ['CMake', '.superdev/cmake/bin/cmakeSum.exe'],
      ['VS', 'built.txt'],
      ['Py', ''],
    ]) {
      if (folder === 'VS' && p.msbuild === 'MSBuild.exe') continue
      const path = home + '/' + folder + ' Demo'
      await dispatch('folder', { path })
      const action = build(folder === 'Py' ? 'go' : 'build')
      await until(() => $('[data-answer]'))
      $(folder === 'Py' ? '[data-answer=skip]' : '[data-answer=yes]').click()
      await action
      if (target && !(await api('exists', { path: path + '/' + target }))) throw Error(folder + ' failed')
      if (folder === 'VS' && !(await api('read', { path: path + '/built.txt' })).text.includes('Debug|x64'))
        throw Error('configuration')
      if (!target) await until(() => termText().includes('py fixture'))
    }
    return 'ok'
  })
  await run('templates', async () => {
    await dispatch('project')
    return document.querySelectorAll('[data-spec]').length
  })
  $('[data-dismiss]')?.click()
  await run('closePrompt', async () => {
    active().dirty = true
    $('#winClose').click()
    await until(() => $('[data-answer=cancel]'))
    $('[data-answer=cancel]').click()
    return active().dirty
  })
  await note('done', true)
}
