import { marked } from 'marked'
import purify from 'dompurify'
import katex from 'katex'
import 'katex/dist/katex.min.css'

// Preserve TeX through Markdown's handling of backslashes and underscores.
export function render(body, source, highlightFences) {
  const math = []
  const md = source.replace(/```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]+?\$\$|\$[^\n$]+\$/g, (raw) => {
    if (!raw.startsWith('$')) return raw
    math.push(raw)
    return '⟪math' + math.length + '⟫'
  })
  const fragment = purify.sanitize(marked.parse(md), {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'em',
      'ul',
      'li',
      'ol',
      'pre',
      'code',
      'blockquote',
      'table',
      'td',
      'tr',
      'thead',
      'tbody',
      'th',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'hr',
      'a',
      'sup',
      'sub',
      'del',
    ],
    ALLOWED_ATTR: highlightFences ? ['class'] : [],
  })
  if (highlightFences) {
    for (const el of fragment.querySelectorAll('[class]')) {
      if (el.tagName !== 'CODE' || !/^language-[a-z0-9+#-]+$/i.test(el.className)) el.removeAttribute('class')
    }
    highlightFences(fragment)
  }
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)
  for (const node of nodes) {
    if (!node.data.includes('⟪math')) continue
    node.replaceWith(
      ...node.data.split(/(⟪math\d+⟫)/g).map((piece) => {
        const raw = math[Number(piece.match(/^⟪math(\d+)⟫$/)?.[1]) - 1]
        if (!raw) return piece
        const span = document.createElement('span'),
          n = raw.startsWith('$$') ? 2 : 1
        katex.render(raw.slice(n, -n), span, {
          displayMode: n === 2,
          throwOnError: false,
          trust: false,
          maxSize: 12,
          maxExpand: 500,
          macros: { '\\bm': '\\boldsymbol' },
        })
        return span
      }),
    )
  }
  body.append(fragment)
}
