import { test } from 'node:test'
import assert from 'node:assert/strict'
import { worlds } from '../src/engine/library.ts'
import { recover } from '../src/engine/archive.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { cleared } from '../src/engine/model.ts'

test('Every library case restores as a separate local project with matching observations; do not trust external results', () => {
  for (const p of worlds) {
    const run = investigate(p, cleared(), p.question)
    const copy = recover(JSON.stringify({ ...p, runs: [{ ...run, answer: 'FAKE RESULT' }] }))
    assert.notEqual(copy.id, p.id)
    assert.equal(copy.origin, 'Imported')
    assert.ok(copy.docs.every((d) => d.origin === 'Imported'))
    assert.equal(copy.runs.length, 0)
    assert.equal(copy.snapshots.length, 1)
    assert.doesNotMatch(JSON.stringify(copy), /FAKE RESULT/)
    const a = evaluate(p),
      b = evaluate(copy)
    assert.equal(a.nodes.size, b.nodes.size)
    for (const [id, f] of a.nodes) {
      assert.equal(b.nodes.get(id)?.value, f.value)
      assert.equal(b.nodes.get(id)?.status, f.status)
    }
  }
})
test('Reject malformed archives: broken references, cycle, duplicate IDs, unsafe links, privilege inflation', () => {
  const p = worlds[1]
  for (const mutate of [
    (x: typeof p) => (x.rules[0].inputs[1] = x.rules[0].id),
    (x: typeof p) => (x.docs[0].url = 'file:///local'),
    (x: typeof p) => (x.docs[0].replaces = 'no-such-record'),
    (x: typeof p) => x.docs.push(x.docs[0]),
    (x: typeof p) => (x.docs[0].valid = '2021-02-29'),
  ]) {
    const copy = structuredClone(p)
    mutate(copy)
    assert.throws(() => recover(JSON.stringify(copy)))
  }
})
