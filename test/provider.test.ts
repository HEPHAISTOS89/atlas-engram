// A two-axis deterministic test adapter exercises the injection point, not ML quality.
import test from 'node:test'
import assert from 'node:assert/strict'
import { rank, type VectorProvider } from '../src/neural/provider.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { cleared, type Source, entryKey } from '../src/engine/model.ts'

function page(i: number): Source {
  const text =
    i === 180
      ? 'A future-only acquisition.'
      : i === 179
        ? 'withdrawn confidential term'
        : i === 171
          ? 'corroborating zeolite observation'
          : 'Filler text line ' + i
  return {
    id: 'd:row-' + i,
    title: 'Paper ' + i,
    text,
    format: 'Text',
    origin: 'Synthetic',
    valid: '2024-01-01',
    known: i === 180 ? '2026-06-01' : '2024-01-01',
    owners: [],
    entries: [{ label: text, quote: text, locator: 'p.1', prose: true, value: text }],
  }
}
const docs = Array.from({ length: 181 }, (_, i) => page(i))
const state = evaluate({ docs, rules: [] }, { ...cleared(), known: '2025-02-01', excluded: [docs[179].id] })
test('A replaceable vector provider receives only scoped text, returns IDs rather than assertions and has a bounded candidate budget', async () => {
  let received: string[] = []
  const provider: VectorProvider = {
    name: 'two-dimensional test projection',
    async encode(texts, notify) {
      received = texts
      notify?.(texts.length, texts.length)
      return texts.map((s) => Float32Array.from(s.includes('zeolite') ? [1, 0] : [0, 1]))
    },
  }
  const batches: number[] = []
  const matches = await rank(provider, state, 'zeolite', (n) => batches.push(n))
  assert.deepEqual(matches, [{ id: entryKey(docs[171], 0), score: 1 }])
  assert.deepEqual(batches, [129])
  assert.equal(received.length, 129)
  assert.ok(!received.join(' ').match(/withdrawn|future-only/))
  received = []
  const noData = evaluate({ docs, rules: [] }, { ...cleared(), known: '2019-01-01' })
  assert.deepEqual(await rank(provider, noData, 'topic'), [])
  assert.equal(received.length, 0)
})
test('A short batch, a different dimension, non-unit vectors and nonfinite coordinates never become semantic evidence', async () => {
  const e = evaluate({ docs: [docs[0]], rules: [] })
  for (const vec of [
    [[1]],
    [[1], [0, 1]],
    [[1], [2]],
    [[1], [NaN]],
    [Array(4097).fill(0), Array(4097).fill(0)],
  ]) {
    await assert.rejects(
      rank(
        {
          name: 'invalid',
          async encode() {
            return vec.map((v) => Float32Array.from(v))
          },
        },
        e,
        'query',
      ),
      /Invalid embedding|finite unit/,
    )
  }
})
