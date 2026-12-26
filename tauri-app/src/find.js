import {
  search,
  SearchQuery,
  getSearchQuery,
  setSearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  replaceNext,
  replaceAll,
  selectMatches,
  openSearchPanel,
} from '@codemirror/search'
import { ic } from './icons'

export function showSearch(view, replace) {
  openSearchPanel(view)
  const panel = view.dom.querySelector('.findbar')
  if (!panel) return
  panel.querySelector('.replaceRow').hidden = !replace
  panel.querySelector('[data-toggle]').classList.toggle('active', replace)
  const input = panel.querySelector('[main-field]')
  input.focus()
  input.select()
}
export const findPanel = search({
  top: true,
  createPanel(view) {
    const dom = document.createElement('div')
    dom.className = 'findbar'
    const button = (key, name, icon) =>
      `<button type="button" title="${name}" aria-label="${name}" data-fn="${key}">${icon ? ic(icon, 16) : name}</button>`
    dom.innerHTML = `<div class="findRow"><button data-toggle title="展开或收起替换">${ic('ChevronRight', 15)}</button><div class="findInput">${ic('Search', 15)}<input main-field="true" placeholder="查找" aria-label="查找">${button('caseSensitive', '区分大小写') + button('wholeWord', '全字匹配') + button('regexp', '正则表达式')}</div><span class="matches"></span>${button('prev', '上一个 · Shift+Enter', 'ArrowUp') + button('next', '下一个 · Enter', 'ArrowDown') + button('all', '选中全部', 'Layers') + button('close', '关闭 · Esc', 'X')}</div>
 <div class="findRow replaceRow" hidden><div class="findInput">${ic('Replace', 15)}<input aria-label="替换为" placeholder="替换为"></div>${button('replace', '替换') + button('replaceAll', '全部替换')}</div>`
    const [input, replacement] = dom.querySelectorAll('input')
    const toggle = dom.querySelector('[data-toggle]'),
      row = dom.querySelector('.replaceRow')
    toggle.onclick = () => {
      row.hidden = !row.hidden
      toggle.classList.toggle('active', !row.hidden)
    }
    const options = ['caseSensitive', 'wholeWord', 'regexp']
    const labels = ['Aa', 'ab', '.*']
    const opts = options.map((name, i) => {
      const el = dom.querySelector('[data-fn=' + name + ']')
      el.textContent = labels[i]
      return el
    })
    const state = () => getSearchQuery(view.state)
    function sync() {
      const q = state()
      input.value = q.search
      replacement.value = q.replace
      opts.forEach((b, i) => {
        b.classList.toggle('active', q[options[i]])
        b.setAttribute('aria-pressed', String(q[options[i]]))
      })
    }
    function count() {
      const q = state(),
        out = dom.querySelector('.matches')
      if (!q.valid) {
        out.textContent = q.search ? '表达式无效' : ''
        return
      }
      let total = 0,
        index = 0
      const cursor = q.getCursor(view.state)
      while (!cursor.next().done && total < 10001) {
        total++
        if (cursor.value.from === view.state.selection.main.from) index = total
      }
      out.textContent = total
        ? (index ? index + ' / ' : '') + (total > 10000 ? '10000+' : total) + ' 项'
        : '无结果'
    }
    function commit() {
      const q = new SearchQuery({
        search: input.value,
        replace: replacement.value,
        ...Object.fromEntries(options.map((k, i) => [k, opts[i].classList.contains('active')])),
      })
      view.dispatch({ effects: setSearchQuery.of(q) })
    }
    const commands = {
      prev: findPrevious,
      next: findNext,
      replace: replaceNext,
      replaceAll,
      all: selectMatches,
      close: closeSearchPanel,
    }
    dom.oninput = commit
    for (const b of dom.querySelectorAll('[data-fn]'))
      b.onclick = () => {
        if (opts.includes(b)) {
          b.classList.toggle('active')
          commit()
          input.focus()
        } else commands[b.dataset.fn](view)
      }
    dom.onkeydown = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        const action =
          e.key === 'Escape'
            ? closeSearchPanel
            : e.target === replacement
              ? replaceNext
              : e.shiftKey
                ? findPrevious
                : findNext
        action(view)
      }
    }
    sync()
    count()
    return {
      dom,
      top: true,
      mount() {
        input.focus()
        input.select()
      },
      update(u) {
        if (getSearchQuery(u.startState) !== state()) sync()
        if (u.docChanged || u.selectionSet || getSearchQuery(u.startState) !== state()) count()
      },
    }
  },
})
