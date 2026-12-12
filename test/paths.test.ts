import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleared, key, makeProject, rewind } from '../src/engine/model.ts'
import { evaluate, provenance } from '../src/engine/evidence.ts'
import { investigate, runState } from '../src/engine/investigate.ts'
import { retain } from '../src/engine/proofs.ts'
import { follow, temporalQuestion } from '../src/engine/analysis/paths.ts'
import { relations, topicView, topics } from '../src/engine/relations.ts'
import { financialCase } from '../src/engine/library.ts'
import { organization } from '../src/engine/experiments.ts'
import { worlds } from '../src/engine/worlds.ts'
import { parseCollection } from '../src/engine/collection.ts'
const lab = worlds[1]
test('Temporal planning applies before retrieval, not as a filter on the final answer', () => {
  const q = 'As of 2025-03-28, what is Power B?'
  const r = investigate(lab, cleared(), q)
  assert.match(r.answer, /109 W/)
  assert.equal(r.scope.valid, '2025-03-28')
  assert.equal(r.scope.known, '2025-03-28')
  assert.equal(r.cited[0].doc, 'd:trialB')
  assert.equal(
    r.results.some((h) => h.id === key('Offset correction')),
    false,
  )
  const restrictive = { ...cleared(), known: '2025-03-19' }
  assert.equal(temporalQuestion(restrictive, q).scope.known, restrictive.known)
  assert.equal(investigate(lab, restrictive, q).status, 'Unknown')
  assert.throws(() => investigate(lab, cleared(), 'Power B as of 2025-02-30'), /valid/)
  assert.match(investigate(lab, cleared(), 'Power B known by 2025-04-04').answer, /116 W/)
})
test('Multi-hop witness expansion, custody, blast radius, scope and abstention', () => {
  const p = organization(),
    e = evaluate(p)
  const search = follow(e, [p.focus])
  assert.ok(search.deepest >= 4)
  assert.ok(follow(e, [p.focus], true, 5).exhausted)
  assert.equal(provenance(e, p.focus).length, 12)
  const who = investigate(p, cleared(), 'Who holds the evidence for Harbor migration?')
  assert.match(who.answer, /Nora Vale/)
  assert.equal(who.cited.length, 12)
  const changed = investigate(p, cleared(), 'What breaks if Nora Vale leaves?')
  assert.match(changed.answer, /2|5 supported/)
  assert.match(changed.answer, /Harbor migration ready; Regional expansion ready/)
  assert.ok(changed.report?.every((s) => s.root && s.refs.length === 12))
  assert.equal(investigate(p, cleared(), 'What breaks if Pat Brown leaves?').status, 'Unknown')
  const after = evaluate(p, { ...cleared(), absent: ['Nora Vale'] })
  assert.equal(
    [...relations(after).hubs.values()].some((h) => h.name === 'Nora Vale'),
    false,
  )
  assert.ok(topics(e, p.focus).some((h) => h.name === 'Nora Vale'))
  assert.ok(topics(e, p.focus).some((h) => h.name === 'Operations'))
})
test('Proof compiler attaches a real graph to a previously unseen comparison; deduplicates and respects snapshots', () => {
  const data = {
    sources: [2022, 2025].map((year, i) => ({
      entity: 'Violet Inc',
      known: '2026-03-11',
      valid: '2025-12-31',
      title: 'Series ' + year,
      text: 'Metric,' + year + '\nResearch and development,' + [18, 36][i] + '\nRevenue,' + [100, 180][i],
      format: 'CSV',
      unit: 'USD millions',
    })),
  }
  const p = { ...makeProject('id', 'Violet'), docs: parseCollection(JSON.stringify(data)) }
  const query = 'Compare Violet R&D and revenue growth from 2022 to 2025'
  const r = investigate(p, cleared(), query)
  const now = retain(p, r),
    e = evaluate(now)
  const root = now.runs[0].report?.[0].root!
  assert.equal(now.rules.length, 3)
  assert.equal(e.nodes.get(root)?.value, 20)
  assert.equal(e.nodes.get(root)?.unit, 'pp')
  assert.equal(runState(e, now.runs[0]), 'Current')
  assert.equal(evaluate(now, { ...cleared(), excluded: [p.docs[0].id] }).nodes.get(root)?.status, 'Unknown')
  assert.equal(rewind(now, r).rules.length, 0)
  assert.equal(retain(p, r, false).rules.length, 0)
  assert.equal(retain(now, investigate(now, cleared(), query)).rules.length, 3)
})
test('A metadata lens is computed from in-scope records only; it never pollutes calculations', () => {
  const p = financialCase(),
    e = evaluate(p)
  const h = [...relations(e).hubs.values()].find((h) => h.type === 'Entity' && h.name === 'Microsoft')!
  assert.ok(h.docs.size >= 6)
  const projection = topicView(e, h.id)
  assert.equal(projection.nodes.size, e.nodes.size + 1)
  assert.equal(e.nodes.has(h.id), false)
  const past = evaluate(p, { ...cleared(), known: '2020-01-01' })
  assert.strictEqual(topicView(past, h.id), past)
})
