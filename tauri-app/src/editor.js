import { basicSetup } from 'codemirror'
import { EditorView, keymap, gutter, GutterMarker, WidgetType, Decoration } from '@codemirror/view'
import { EditorState, Compartment, StateEffect, StateField, Prec } from '@codemirror/state'
import { indentWithTab, undo, redo, indentMore, indentLess, toggleComment } from '@codemirror/commands'
import { findNext } from '@codemirror/search'
import { findPanel, showSearch } from './find'
import { sticky } from './sticky'
import { markdown } from '@codemirror/lang-markdown'
import { foldAll, unfoldAll, toggleFold } from '@codemirror/language'
import { snippetCompletion, startCompletion } from '@codemirror/autocomplete'
import { indentUnit, syntaxHighlighting, HighlightStyle } from '@codemirror/language'
import { highlightTree, tags as t } from '@lezer/highlight'
import { cpp } from '@codemirror/lang-cpp'
import { python } from '@codemirror/lang-python'
import { javascript } from '@codemirror/lang-javascript'
import { html } from '@codemirror/lang-html'
import { css } from '@codemirror/lang-css'
import { json } from '@codemirror/lang-json'
import { ext } from './icons'
const languages = {
  md: markdownEditor,
  markdown: markdownEditor,
  cpp,
  c,
  cc: cpp,
  cxx: cpp,
  h: cpp,
  hpp: cpp,
  rc: cpp,
  py: python,
  js: javascript,
  jsx: () => javascript({ jsx: true }),
  ts: () => javascript({ typescript: true }),
  html,
  htm: html,
  css,
  json,
}
const fencedLanguage = (name) => {
  const type =
    { 'c++': 'cpp', python: 'py', javascript: 'js', typescript: 'ts' }[name.toLowerCase()] ||
    name.toLowerCase()
  if (['md', 'markdown'].includes(type) || !Object.hasOwn(languages, type)) return null
  return languages[type]().language
}
function markdownEditor() {
  return markdown({ codeLanguages: fencedLanguage })
}
export function highlightFences(page) {
  for (const el of page.querySelectorAll('pre > code[class^="language-"]')) {
    const language = fencedLanguage(el.className.slice(9))
    const text = el.textContent
    if (!language || text.length > 100000) continue
    let cursor = 0
    const output = document.createDocumentFragment()
    highlightTree(language.parser.parse(text), highlight, (from, to, cls) => {
      const span = document.createElement('span')
      span.className = cls
      span.textContent = text.slice(from, to)
      output.append(text.slice(cursor, from), span)
      cursor = to
    })
    output.append(text.slice(cursor))
    el.replaceChildren(output)
  }
}
function c() {
  return cpp()
}
const highlight = HighlightStyle.define([
  { tag: t.heading, color: 'var(--accent)', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: [t.link, t.url], color: 'var(--type)', textDecoration: 'underline' },
  { tag: t.monospace, color: 'var(--string)' },
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.operatorKeyword], color: 'var(--kw)' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], color: 'var(--string)' },
  { tag: [t.typeName, t.className, t.tagName, t.standard(t.variableName)], color: 'var(--type)' },
  { tag: [t.number, t.bool, t.null, t.literal], color: 'var(--num)' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--comment)', fontStyle: 'italic' },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.function(t.variableName))],
    color: 'var(--fn)',
  },
  { tag: [t.meta, t.processingInstruction, t.macroName], color: 'var(--accent)' },
])
class Dot extends GutterMarker {
  toDOM() {
    let e = document.createElement('span')
    e.className = 'breakdot'
    return e
  }
}
const dot = new Dot()
const proposal = StateEffect.define()
class Ghost extends WidgetType {
  constructor(text) {
    super()
    this.text = text
  }
  toDOM() {
    const span = document.createElement('span')
    span.className = 'aiGhost'
    span.textContent = this.text
    return span
  }
}
const suggestion = StateField.define({
  create: () => null,
  update(current, tr) {
    const effect = tr.effects.find((e) => e.is(proposal))
    if (effect) return effect.value
    return tr.docChanged || tr.selection ? null : current
  },
  provide: (field) =>
    EditorView.decorations.from(field, (value) =>
      value
        ? Decoration.set([Decoration.widget({ widget: new Ghost(value.text), side: 1 }).range(value.pos)])
        : Decoration.none,
    ),
})
const settings = new Compartment()
function options(p) {
  return [
    EditorState.tabSize.of(+p.tab),
    indentUnit.of(' '.repeat(+p.tab)),
    ...(p.wrap ? [EditorView.lineWrapping] : []),
  ]
}
export function create(parent, doc, p, onChange = () => {}, action = () => {}) {
  let language = (languages[ext(doc.name)] || (() => null))()
  let lang = ext(doc.name),
    guard = false
  const clang = async (ctx) => {
    if (!p.semantic || !doc.path) return null
    const match = ctx.matchBefore(/[A-Za-z_]\w*/)
    if (!ctx.explicit && !match && !ctx.matchBefore(/(?:\.|::|->)/)) return null
    const result = await action('completion', ctx)
    if (ctx.aborted || !result) return null
    const items = result.items || result
    return {
      from: match?.from ?? ctx.pos,
      options: items.map((item) => ({
        label: item.filterText || item.label.trim(),
        detail: item.detail || item.label,
        type:
          {
            2: 'method',
            3: 'function',
            4: 'constructor',
            5: 'property',
            6: 'variable',
            7: 'class',
            14: 'keyword',
          }[item.kind] || 'text',
        apply: item.textEdit?.newText || item.insertText || item.label.trim(),
      })),
      validFor: /^\w*$/,
    }
  }
  const source = (ctx) => {
    const word = ctx.matchBefore(/[\w$]+/)
    if ((!word && !ctx.explicit) || (word && word.text.length < 2 && !ctx.explicit)) return null
    let snippets = (p.extensions || [])
      .flatMap((x) => x.snippets || [])
      .filter((x) => x.ext.includes(lang) || x.ext.includes('*'))
      .map((x) => snippetCompletion(x.body, { label: x.prefix, detail: x.name, type: 'text' }))
    let names = [...new Set(ctx.state.doc.toString().match(/[a-zA-Z_]\w{2,}/g) || [])]
      .filter((x) => x !== word?.text)
      .slice(0, 400)
    return {
      from: word?.from ?? ctx.pos,
      options: [...snippets, ...names.map((label) => ({ label, type: 'variable' }))],
      validFor: /^\w*$/,
    }
  }
  const marks = gutter({
    class: 'breaks',
    lineMarker: (v, line) => (doc.points?.has(v.state.doc.lineAt(line.from).number) ? dot : null),
    domEventHandlers: {
      mousedown(v, line) {
        const n = v.state.doc.lineAt(line.from).number
        doc.points ??= new Set()
        doc.points.has(n) ? doc.points.delete(n) : doc.points.add(n)
        v.dispatch({ effects: settings.reconfigure(options(p)) })
        action('point', n)
        return true
      },
    },
    lineMarkerChange: () => true,
  })
  const view = new EditorView({
    parent,
    state:
      doc.state ||
      EditorState.create({
        doc: doc.text || '',
        extensions: [
          marks,
          suggestion,
          Prec.highest(
            keymap.of([
              {
                key: 'Tab',
                run: (v) => {
                  const item = v.state.field(suggestion)
                  if (!item) return false
                  v.dispatch({
                    changes: { from: item.pos, insert: item.text },
                    selection: { anchor: item.pos + item.text.length },
                    scrollIntoView: true,
                  })
                  return true
                },
              },
              {
                key: 'Escape',
                run: (v) => {
                  if (!v.state.field(suggestion)) return false
                  v.dispatch({ effects: proposal.of(null) })
                  return true
                },
              },
            ]),
          ),
          findPanel,
          basicSetup,
          ...(parent.classList.contains('editor') ? [sticky] : []),
          syntaxHighlighting(highlight),
          settings.of(options(p)),
          ...(language
            ? [
                language,
                language.language.data.of({ autocomplete: source }),
                language.language.data.of({ autocomplete: clang }),
              ]
            : []),
          keymap.of([indentWithTab]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !guard) {
              doc.text = u.state.doc.toString()
              doc.dirty = true
              onChange(doc)
            }
            if (u.selectionSet || u.docChanged) {
              let pos = u.state.selection.main.head,
                l = u.state.doc.lineAt(pos)
              action('pos', [l.number, pos - l.from + 1])
            }
          }),
          EditorView.domEventHandlers({
            focus() {
              action('focus')
            },
            contextmenu(e) {
              e.preventDefault()
              action('context', e)
              return true
            },
            mousedown(e, v) {
              if (e.ctrlKey) {
                const pos = v.posAtCoords(e)
                if (pos != null) v.dispatch({ selection: { anchor: pos } })
                action('definition')
                return true
              }
            },
            keyup(e) {
              if (e.key === '(') action('hint')
              if (['Escape', ')'].includes(e.key)) action('unhint')
            },
            wheel(e) {
              if (e.ctrlKey) {
                e.preventDefault()
                action('zoom', e.deltaY < 0 ? 1 : -1)
                return true
              }
            },
          }),
        ],
      }),
  })
  view.suggest = (text) =>
    view.dispatch({ effects: proposal.of({ text, pos: view.state.selection.main.head }) })
  view.go = (n, col = 1) => {
    let line = view.state.doc.line(Math.min(Math.max(1, n), view.state.doc.lines))
    let anchor = Math.min(line.to, line.from + col - 1)
    view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
    view.focus()
  }
  view.run = (k) =>
    ({
      undo,
      redo,
      find: (v) => showSearch(v, false),
      replace: (v) => showSearch(v, true),
      foldAll,
      unfoldAll,
      fold: toggleFold,
      next: findNext,
      comment: toggleComment,
      complete: startCompletion,
      indent: indentMore,
      outdent: indentLess,
    })[k]?.(view)
  view.configure = () => view.dispatch({ effects: settings.reconfigure(options(p)) })
  return view
}
