import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleared, frame, key, makeProject, rewind } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { baseline, cutSets, organization, lossReport, linkSeries } from '../src/engine/experiments.ts'
import { financialCase } from '../src/engine/library.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { worlds } from '../src/engine/worlds.ts'
import { investigate, runState } from '../src/engine/investigate.ts'
const p = worlds[0]
const field = key('R&D FY2026')
test('Numeric challenge flips a conclusion, blocks a contradiction, then restores the original evidence', () => {
  const original = JSON.stringify(p)
  const run = investigate(p, cleared(), p.question)
  const scope = { ...cleared(), intervention: { field, action: 'replace' as const, value: 34550000000 } }
  const changed = evaluate(p, scope)
  assert.equal(changed.nodes.get(p.focus)?.value, 'No')
  assert.ok(changed.nodes.get(p.focus)?.hypothetical)
  assert.equal(runState(changed, run), 'Invalidated')
  const experiment = investigate(p, scope, p.question)
  assert.match(experiment.answer, /simulat/i)
  assert.equal(
    evaluate(p, { ...scope, intervention: { ...scope.intervention, action: 'dispute' } }).nodes.get(p.focus)
      ?.status,
    'Conflict',
  )
  assert.equal(evaluate(p, baseline(scope)).nodes.get(p.focus)?.value, 'Yes')
  assert.equal(JSON.stringify(p), original)
})
test('Verified witness cuts never treat duplicated evidence as a single point of failure', () => {
  const enriched = { ...p, docs: p.docs.flatMap((d) => [d, { ...d, id: d.id + '/copy' }]) }
  const cuts = cutSets(enriched, evaluate(enriched), p.focus)
  assert.equal(cuts.length, 2)
  for (const c of cuts) {
    assert.equal(c.cut.length, 2)
    assert.equal(
      evaluate(enriched, { ...cleared(), excluded: c.cut.slice(0, 1) }).nodes.get(p.focus)?.value,
      'Yes',
    )
    assert.equal(
      evaluate(enriched, { ...cleared(), excluded: c.cut }).nodes.get(p.focus)?.status,
      'Unknown',
    )
  }
})
test('Team exit breaks linked programs. Handover protects only if the recipient remains; explicit source removal wins', () => {
  const p = organization(),
    b = evaluate(p),
    team = p.organization!.teams['Data systems']
  const s = { ...cleared(), absent: team }
  const r = lossReport(p, b, evaluate(p, s))
  assert.equal(r.atRisk.length, 2)
  assert.equal(r.projected.length, 4)
  assert.ok(r.projected.every((x) => x.projects.length === 2))
  const handoffs = r.projected.map((x) => ({ doc: x.source.id, owner: 'Iris Page' }))
  assert.equal(lossReport(p, b, evaluate(p, { ...s, handoffs })).atRisk.length, 0)
  assert.equal(
    evaluate(p, { ...s, handoffs, absent: team.concat('Iris Page') }).nodes.get(p.focus)?.status,
    'Unknown',
  )
  assert.equal(
    evaluate(p, { ...s, handoffs, excluded: [handoffs[0].doc] }).nodes.get(p.focus)?.status,
    'Unknown',
  )
  assert.equal(b.nodes.get(key('Harbor migration · Approved'))?.status, 'Conflict')
  assert.equal(
    evaluate(p, { ...cleared(), known: '2025-07-01' }).nodes.get(key('Harbor migration · Approved'))?.value,
    'Yes',
  )
})
test('Statement matrix produces a real dependency graph and degrades when evidence is lost', () => {
  const c = financialCase()
  const e = evaluate(c)
  assert.equal(e.nodes.get(key('Microsoft · R&D FY2025'))?.value, 32488000000)
  assert.ok(e.nodes.size > 100)
  assert.ok(c.rules.every((r) => !r.question))
  assert.equal(linkSeries(c).rules.length, c.rules.length)
  assert.equal(e.nodes.get(c.focus)?.value, (100 * (34550 - 18752)) / 18752)
  const s = e.nodes.get(c.focus)!.sources
  assert.equal(evaluate(c, { ...cleared(), excluded: [s[0]] }).nodes.get(c.focus)?.status, 'Unknown')
})
test('Arrival time is not disclosure time; a late document cannot silently change a pinned frame', () => {
  const docs = parseCollection(
    JSON.stringify({
      sources: [{ title: 'Later arrival', known: '2020-12-10', valid: '2020-10-23', text: 'Yield: 25 kg' }],
    }),
  )
  const initial = makeProject('test', 'Archive')
  const saved = frame(initial, cleared())
  const next = { ...initial, docs: docs.map((d) => ({ ...d, ingested: '2025-03-01T12:00:00Z' })) }
  assert.equal(evaluate(next, { ...cleared(), known: '2020-12-10' }).available.length, 1)
  assert.equal(
    evaluate(next, { ...cleared(), known: '2020-12-10', recorded: '2025-02-28' }).available.length,
    0,
  )
  assert.equal(evaluate(rewind(next, saved)).available.length, 0)
})
