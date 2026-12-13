import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readResearch, ask } from '../mcp/client.ts'
const peer = 'test/fixture-peer.mjs'
test('Tool discovery follows opaque cursors; the subsequent data pages have a separate numeric cursor', async () => {
  const r = await readResearch('tool', peer)
  assert.equal(r.pages, 2)
  assert.equal(r.project.docs.length, 2)
  assert.equal(ask(r.project, 'Sum of Field 0 and Field 1').status, 'Derived')
  for (const [mode, pattern] of [
    ['loop', /repeated/],
    ['dupe', /ambiguous/],
    ['drift', /revision/],
  ] as const)
    await assert.rejects(readResearch(mode, peer), pattern)
})
test('A pinned, listed MCP text resource and the tool adapter give identical answers and citations', async () => {
  const file = 'research/canada.atlas.json'
  const pin = {
    uri: 'research://briefing/edition',
    sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
  }
  const [a, b] = await Promise.all([readResearch(file, peer, pin), readResearch(file)])
  assert.equal(a.revision, b.revision)
  const q =
    'Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?'
  const x = ask(a.project, q),
    y = ask(b.project, q)
  assert.equal(x.status, 'Derived')
  assert.equal(x.answer, y.answer)
  assert.deepEqual(x.citations, y.citations)
  await assert.rejects(readResearch(file, peer, { ...pin, sha256: '0'.repeat(64) }), /digest/)
  await assert.rejects(readResearch(file, peer, { ...pin, uri: 'research://other' }), /Missing/)
  await assert.rejects(readResearch(file, peer), /capabilities/)
})
