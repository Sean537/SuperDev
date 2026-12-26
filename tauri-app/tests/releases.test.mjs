import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latest } from '../src/versions.js'
test('release comparison uses numeric stable tags from both sources', () => {
  const x = latest(
    [
      { source: 'GitHub', tags: ['v1.3.1', 'v2.0.0-beta'] },
      { source: 'Gitee', tags: ['Super Dev v1.13.0'] },
    ],
    '1.4.0',
  )
  assert.equal(x.state, 'new')
  assert.equal(x.source, 'Gitee')
  assert.equal(latest([{ tags: ['v1.0.0'] }], '1.0.0').state, 'current')
})
test('empty, nonstandard, partially available and unreachable repositories are distinct', () => {
  assert.equal(latest([{ tags: [] }, { error: '404' }], '1.0.0').state, 'empty')
  assert.equal(latest([{ tags: ['preview'] }], '1.0.0').state, 'unrecognized')
  assert.equal(latest([{ error: 'timeout' }], '1.0.0').state, 'error')
})
