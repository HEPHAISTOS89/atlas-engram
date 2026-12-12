import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directory } from '../src/engine/enterprise.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { lossReport } from '../src/engine/experiments.ts'
import { cleared } from '../src/engine/model.ts'
import { recover } from '../src/engine/archive.ts'

test('Directory · 5,000 synthetic custodians, team departure, cross-site continuity and archive recovery', () => {
  const p = directory()
  const roster = Object.values(p.organization!.teams)
  assert.equal(new Set(p.docs.flatMap((x) => x.owners)).size, 5000)
  assert.equal(roster.length, 50)
  const a = evaluate(p),
    absent = roster[0],
    b = evaluate(p, { ...cleared(), absent })
  const risk = lossReport(p, a, b)
  assert.equal(a.nodes.size, 6400)
  assert.equal(risk.atRisk.length, 2)
  assert.equal(risk.projected.length, 56)
  assert.equal(b.nodes.get(p.focus)?.status, 'Unknown')
  const handoffs = risk.projected.map((x) => ({ doc: x.source.id, owner: roster[2][0] }))
  assert.equal(evaluate(p, { ...cleared(), absent, handoffs }).nodes.get(p.focus)?.value, 'Yes')
  assert.equal(
    evaluate(p, { ...cleared(), absent: [...absent, roster[2][0]], handoffs }).nodes.get(p.focus)?.status,
    'Unknown',
  )
  const copy = recover(JSON.stringify(p))
  assert.deepEqual(copy.organization, p.organization)
  assert.equal(evaluate(copy).nodes.get(copy.focus)?.value, 'Yes')
})
