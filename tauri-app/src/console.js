import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
export function create(node, p, onData, onResize) {
  const term = new Terminal({
    fontFamily: p.font,
    fontSize: p.termSize,
    lineHeight: 1.29,
    cursorBlink: true,
    cursorStyle: 'bar',
    cursorWidth: 2,
    scrollback: 1800,
    allowTransparency: false,
    theme: {
      background: getComputedStyle(document.body).getPropertyValue('--bg').trim(),
      foreground: getComputedStyle(document.body).getPropertyValue('--text').trim(),
      cursor: '#6098ff',
      red: '#ff748c',
      green: '#51d9a6',
      blue: '#649bff',
      yellow: '#f9c46a',
      magenta: '#d4a0ff',
      cyan: '#65d5ee',
    },
  })
  const fit = new FitAddon()
  term.loadAddon(fit)
  term.open(node)
  term.onData(onData)
  term.onResize(onResize)
  const resize = new ResizeObserver(() => {
    if (node.offsetWidth && node.offsetHeight) fit.fit()
  })
  resize.observe(node)
  term.attachCustomKeyEventHandler((e) => {
    if (e.ctrlKey && e.key === 'c' && term.hasSelection()) {
      if (e.type === 'keydown') navigator.clipboard.writeText(term.getSelection())
      return false
    }
    return true
  })
  fit.fit()
  return { term, fit, resize }
}
