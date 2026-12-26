import { ViewPlugin } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
export const sticky = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.node = document.createElement('div')
      this.node.className = 'scopeHeader'
      view.scrollDOM.before(this.node)
      this.queue = () => {
        cancelAnimationFrame(this.frame)
        this.frame = requestAnimationFrame(() => this.draw(view))
      }
      view.scrollDOM.addEventListener('scroll', this.queue)
      this.view = view
      this.queue()
    }
    update(u) {
      if (u.docChanged || u.viewportChanged || u.geometryChanged) this.queue()
    }
    draw(v) {
      const doc = v.state.doc,
        scroll = v.scrollDOM
      const top = v.lineBlockAtHeight(Math.max(0, scroll.scrollTop - v.documentPadding.top)).from
      let node = syntaxTree(v.state).resolveInner(top, 1),
        lines = []
      for (; node; node = node.parent) {
        if (
          !/^(CompoundStatement|Block|Body|ClassSpecifier|Element|FunctionDefinition|ClassDefinition|NamespaceDefinition|SwitchBody|DeclarationList|ObjectExpression)$/.test(
            node.name,
          )
        )
          continue
        let line = doc.lineAt(node.from)
        if (/^\s*[{:]?\s*$/.test(line.text) && line.number > 1) line = doc.line(line.number - 1)
        if (line.from >= top || !line.text.trim() || lines.some((x) => x.number === line.number)) continue
        lines.push(line)
      }
      const list = lines.slice(0, 3).reverse()
      this.node.style.top = scroll.offsetTop + 'px'
      this.node.style.left = (v.dom.querySelector('.cm-gutters')?.offsetWidth || 0) + 'px'
      this.node.replaceChildren(
        ...list.map((l) => {
          const b = document.createElement('button')
          b.textContent = l.text.trim()
          b.title = '返回第 ' + l.number + ' 行'
          b.onclick = () => v.go(l.number)
          return b
        }),
      )
    }
    destroy() {
      cancelAnimationFrame(this.frame)
      this.view.scrollDOM.removeEventListener('scroll', this.queue)
      this.node.remove()
    }
  },
)
