import { test } from 'node:test'
import { defaults } from '../src/model.js'
import { pack, unpack } from '../src/preferences.js'
import { unzipSync, strFromU8 } from 'fflate'
import assert from 'node:assert/strict'
test('settings ZIP round trip leaves recent paths out and rejects invalid fonts sizes', () => {
  const archive = pack({
    ...defaults,
    font: 'Consolas',
    recent: ['secret'],
    keys: { shell: 'F1' },
    compilers: ['C:/bin/cl.exe'],
  })
  const text = strFromU8(unzipSync(archive)['studio.json'])
  assert.ok(!text.includes('secret'))
  const result = unpack(archive, { ...defaults, compilers: [] })
  assert.equal(result.font, 'Consolas')
  assert.equal(result.keys.shell, 'F1')
  assert.equal(result.compilers[0], 'C:/bin/cl.exe')
  assert.throws(() => unpack(pack({ ...defaults, size: 0 }), defaults))
})
