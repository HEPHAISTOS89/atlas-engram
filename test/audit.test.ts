import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleared } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { confirms, independent } from '../src/engine/analysis/audit.ts'
import { financialCase } from '../src/engine/library.ts'

test('Rational checks cover denominator, sign, currency-scale exponents and percentage units', () => {
  assert.equal(confirms('change', [156, 125], 24.8), true)
  assert.equal(confirms('change', [156, 125], 0.248), false)
  assert.equal(confirms('ratio', [30, 0], 0), false)
  assert.equal(confirms('share', [30, -70], -300 / 7), true)
  assert.equal(confirms('sum', [0.1, 0.2], 0.1 + 0.2), true)
  assert.equal(confirms('greater', [0.1, 0.1], 'Yes'), false)
  assert.equal(confirms('average', [3e16, 1e16], 2e16), true)
})
test('Independent checker rejects an altered proof, a changed chart and a valid but unrelated citation', () => {
  const p = financialCase(),
    e = evaluate(p)
  const run = investigate(p, cleared(), p.question)
  const review = independent(e, run)
  assert.ok(review.ok && review.arithmetic >= 9)
  for (const mutate of [
    (x: typeof run) => (x.report![0].proof![0].value = 998),
    (x: typeof run) => (x.report![0].series![1].end = 420),
    (x: typeof run) => (x.report![0].refs[0] = x.report![1].refs[0]),
    (x: typeof run) => x.cited.shift(),
  ]) {
    const x = structuredClone(run)
    mutate(x)
    assert.equal(independent(e, x).ok, false)
  }
})
