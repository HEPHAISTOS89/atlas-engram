import { test } from 'node:test'
import assert from 'node:assert/strict'
import { challenge, verifyReview } from '../src/engine/review.ts'
import { cleared, makeProject } from '../src/engine/model.ts'
import { investigate } from '../src/engine/investigate.ts'
import { parseCollection } from '../src/engine/collection.ts'
const project = makeProject('review', 'Review')
project.docs = parseCollection(
  JSON.stringify({
    sources: ['A', 'B', 'C'].map((title, i) => ({
      title,
      valid: '2021-01-01',
      known: '2021-01-0' + (i + 1),
      text: 'Level: ' + (i === 2 ? 9 : 8) + ' m',
    })),
  }),
)
const run = investigate(project, { ...cleared(), known: '2021-01-02' }, 'Level')
test('Adaptive challenger proceeds to a pair if duplicate evidence survives both single withdrawals', () => {
  const brief = { project, run, kind: 'withdrawal' as const }
  const review = challenge(brief)
  assert.equal(review.trials, 3)
  assert.equal(review.scenario?.excluded.length, 2)
  assert.deepEqual(review.changed, ['f:level'])
  assert.ok(verifyReview(brief, review))
  assert.ok(!verifyReview(brief, { ...review, changed: [] }))
  assert.ok(!verifyReview(brief, { ...review, scenario: { ...review.scenario!, known: '2021-01-03' } }))
  assert.deepEqual(run.scope.excluded, [])
})
test('Rewind skips redundant copy to locate first change and keeps effective time fixed', () => {
  const brief = { project, run, kind: 'chronology' as const }
  const review = challenge(brief)
  assert.equal(review.scenario?.known, '2020-12-31')
  assert.equal(review.scenario?.valid, run.scope.valid)
  assert.equal(review.trials, 2)
  assert.ok(verifyReview(brief, review))
})
test('A later conflicting label is not a majority vote', () => {
  const latest = investigate(project, cleared(), 'Level')
  assert.equal(latest.status, 'Conflict')
  const review = challenge({ project, run: latest, kind: 'withdrawal' })
  assert.deepEqual(review.scenario?.excluded, [project.docs[2].id])
  assert.match(review.trace.detail, /conflicting input/)
})
