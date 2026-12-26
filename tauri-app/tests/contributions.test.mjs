import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { load } from '../src/extensions.js'
import { graph, actions, groups } from '../src/model.js'

test('merge edges diverge and join at a shared ancestor', () => {
  const g = graph([
    ['D', 'C B'],
    ['C', 'A'],
    ['B', 'A'],
    ['A', ''],
  ])
  assert.deepEqual(
    g.map((v) => v.edges),
    [
      [
        [0, 0],
        [0, 1],
      ],
      [
        [0, 0],
        [1, 1],
      ],
      [
        [0, 0],
        [1, 0],
      ],
      [],
    ],
  )
  assert.deepEqual(
    g.map((v) => v.lane),
    [0, 0, 1, 0],
  )
})
test('all menu actions are defined and key bindings are unique', () => {
  for (const [, ...items] of Object.values(groups))
    for (const id of items) if (id !== '-') assert.ok(actions[id], id)
  let keys = Object.values(actions)
    .map((x) => x[2])
    .filter(Boolean)
  assert.equal(keys.length, new Set(keys).size)
})
function pack(files) {
  return new Blob([
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => ['extension/' + k, strToU8(JSON.stringify(v))]),
      ),
    ),
  ])
}
test('VSIX contributions accept valid colors and retain snippet stops', async () => {
  const f = pack({
    'package.json': {
      name: 'kit',
      contributes: {
        themes: [{ label: 'sea', path: './sea.json' }],
        snippets: [{ language: 'cpp', path: './snip.json' }],
      },
    },
    'sea.json': {
      colors: { 'editor.background': '#121212', 'editor.foreground': 'url(https://example.invalid)' },
    },
    'snip.json': { Print: { prefix: ['p', 'out'], body: ['cout << $1;', '$0'] } },
  })
  const data = await load(f)
  assert.equal(data.snippets[0].body, 'cout << $' + '{1};\n$' + '{0}')
  assert.equal(data.snippets.length, 2)
  assert.ok(data.snippets[1].ext.includes('cpp'))
  assert.equal(data.themes[0].colors[0], '#121212')
  assert.ok(data.themes[0].colors[4].startsWith('#'))
})
test('code-only VSIX is rejected without running an extension', async () => {
  await assert.rejects(load(pack({ 'package.json': { main: './activate.js' } })), /声明式/)
})
