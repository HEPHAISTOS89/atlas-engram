import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseCollection } from '../src/engine/collection.ts'
import { makeProject, cleared, entryKey } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { corporateEdge, ownerRequest } from '../src/engine/analysis/ownership.ts'
import { auditOwnership } from '../src/engine/analysis/owner-audit.ts'
import { readOriginals } from '../src/engine/analysis/original.ts'
import { independent } from '../src/engine/analysis/audit.ts'
import { relations } from '../src/engine/relations.ts'
import { candidates } from '../src/neural/candidates.ts'
import { passageRank, rerank } from '../src/engine/analysis/rerank.ts'
const original = JSON.parse(readFileSync('research/chain.atlas.json', 'utf8')).sources as {
  title: string
  text: string
  known: string
  valid: string
}[]
const target = 'What was the FY2025 revenue of the ultimate parent of Tideglass?'
const current = { ...cleared(), known: '2026-03-31', valid: '2026-03-31' }
const doc = (text: string, title = 'Other disclosure') => ({
  title,
  known: '2026-01-01',
  valid: '2025-12-31',
  text,
})
function sample(sources: unknown[] = original) {
  const p = makeProject('p', 'Audit')
  p.docs = parseCollection(JSON.stringify({ sources }))
  return p
}
test('Graph topics and the adaptive plan use the same available ownership edges', () => {
  const p = sample(),
    r = investigate(p, current, target)
  assert.equal(r.answer, 'Skerry Holdings · Revenue · FY2025: USD 418,000,000')
  assert.equal(r.cited.length, 5)
  assert.equal(r.steps.filter((s) => s.actor === 'Registry lookup').length, 4)
  assert.equal(r.steps.filter((s) => s.actor === 'Statement lookup').length, 1)
  const direct = investigate(p, current, 'Who is the direct parent of Tideglass?')
  assert.equal(direct.answer, 'Dunlin Ports is the direct parent of Tideglass.')
  assert.equal(direct.steps.filter((s) => s.actor === 'Registry lookup').length, 2)
  assert.ok(!direct.steps.some((s) => s.actor === 'Statement lookup'))
  const g = relations(evaluate(p, current))
  assert.equal(g.hubs.get('x:Entity:meridian freight')?.docs.size, 2)
  assert.equal(g.hubs.has('x:Entity:bancroft marine'), false)
  for (let i = 0; i < 5; i++) {
    const missing = investigate(p, { ...current, excluded: [p.docs[i].id] }, target)
    assert.equal(missing.status, 'Unknown')
    assert.equal(missing.cited.length, 0)
  }
  assert.equal(investigate(p, { ...current, known: '2026-02-19' }, target).status, 'Unknown')
  assert.equal(investigate(p, current, 'Who ultimately owns Tideglass as of 2024-12-31?').status, 'Unknown')
  assert.equal(
    investigate(p, current, 'Show the FY2024 net income of the ultimate parent of Tideglass.').answer,
    'Skerry Holdings · Net income · FY2024: USD 27,000,000',
  )
})
test('No voting over competing aliases, parents, opposing disclosures, cycles or accounts', () => {
  for (const statement of [
    'Tideglass is an alias of Argo Paper.',
    'Meridian Freight is a subsidiary of Riviera.',
    'Meridian Freight is not a subsidiary of Dunlin Ports.',
    'Dunlin Ports does not own 100% of Meridian Freight.',
    'Quay is an alias of Meridian Freight.\nQuay is not a subsidiary of Dunlin Ports.',
    'Dunlin Ports is not the parent company of Tideglass.',
    'Skerry Holdings is the parent company of Meridian Freight.',
    'Dunlin Ports is a subsidiary of Meridian Freight.',
    'Skerry Holdings is a subsidiary of Continent.',
  ]) {
    const r = investigate(sample([...original, doc(statement)]), current, target)
    assert.equal(r.status, 'Conflict', statement + ' ' + r.answer)
    assert.ok(r.cited.length >= 2)
  }
  const changed = {
    ...original[4],
    title: 'Correction not linked',
    text: original[4].text.replace('418', '428'),
  }
  assert.equal(investigate(sample([...original, changed]), current, target).status, 'Conflict')
  const circle = sample([doc('Hearth is a subsidiary of Globe.\nGlobe is a subsidiary of Hearth.')])
  assert.equal(investigate(circle, current, 'Who ultimately owns Hearth?').status, 'Conflict')
  const path = Array.from({ length: 17 }, (_, i) =>
    doc('Port ' + i + ' is a subsidiary of Port ' + (i + 1) + '.'),
  )
  const bounded = investigate(
    sample([...path, doc('Port 17 has no parent company.')]),
    current,
    'Who ultimately owns Port 0?',
  )
  assert.equal(bounded.status, 'Unknown')
  assert.match(bounded.answer, /16-step/)
  for (const bad of [
    'Yarrow may own Shore.',
    'Yarrow is a subsidiary of Shore if approved.',
    'Yarrow was formerly a subsidiary of Shore.',
    'Shore owns 25% of Yarrow.',
    'Yarrow is a subsidiary of Shore or Camp.',
    'If approved Yarrow is a subsidiary of Shore.',
    'Yarrow is a subsidiary of Shore pending consent.',
    'Yarrow is a subsidiary of Shore and Camp.',
  ])
    assert.equal(corporateEdge(bad), undefined, bad)
})
test('Independent chain audit rejects wrong direction, role, omitted citations, display, fiscal period, scale and actual raw amount', () => {
  const p = sample(),
    r = investigate(p, current, target),
    e = evaluate(p, current),
    q = ownerRequest(target)!
  assert.equal(auditOwnership(e, q, r), true)
  for (const mutate of [
    (a: typeof r) => (a.report![1].body = 'Dunlin Ports → Meridian Freight'),
    (a: typeof r) => (a.report![1].title = 'Trading name'),
    (a: typeof r) => a.cited.shift(),
    (a: typeof r) => (a.cited[0] = a.cited[1]),
    (a: typeof r) => (a.answer = a.answer.replace('418', '419')),
    (a: typeof r) => a.report!.splice(1, 1),
    (a: typeof r) => (a.report![4].body = 'USD 428,000,000'),
  ]) {
    const copy = structuredClone(r)
    mutate(copy)
    assert.equal(auditOwnership(e, q, copy), false, String(mutate))
  }
  for (const change of [
    (s: string) => s.replace('2025', '2026'),
    (s: string) => s.replace('418', '430'),
    (s: string) => s.replace('Revenue', 'Cost'),
  ]) {
    const copy = structuredClone(p)
    copy.docs[4].text = change(copy.docs[4].text)
    assert.equal(auditOwnership(evaluate(copy, current), q, r), false)
  }
  p.docs[4].note = p.docs[4].note?.replace('millions', 'thousands')
  assert.equal(auditOwnership(evaluate(p, current), q, r), false)
  const path = sample()
  path.docs[1].text = 'Meridian Freight is a subsidiary of Arc.'
  assert.equal(auditOwnership(evaluate(path, current), q, r), false)
})
test('A summary can be internally consistent and still disagree with the original amount', () => {
  const p = sample([
    doc('Units shipped: 7450\nReceipt: USD 418 million\nReceivable: ($350)\nCash: 150 USD\nBond: 18.6%'),
  ])
  for (const [i, x] of p.docs[0].entries.entries()) {
    const r = investigate(p, current, x.label)
    assert.equal(r.status, 'Reported', x.label)
    const checked = independent(evaluate(p, current), r)
    assert.equal(checked.originals.cells, 1, x.label)
    assert.equal(independent(evaluate(p, current), { ...r, answer: r.answer + '0' }).ok, false)
    const corrupt = structuredClone(p)
    corrupt.docs[0].entries[i].value = 9
    assert.equal(investigate(corrupt, current, x.label).status, 'Unknown')
  }
})
test('A fiscal scale applies only to levels, never percentages, EPS, ratios or missing markers', () => {
  const sheet = {
    ...doc(
      '"Year ended March 31, (in millions)",2025,2024\nRevenue,"$1,470",$(15)\nMargin,12%,9%\nDiluted EPS,$3.20,$1.50\nLeverage ratio,15.18,16.57\nGross profit,—,$71',
      'North',
    ),
    format: 'CSV',
    entity: 'North',
  }
  const p = sample([sheet])
  const d = p.docs[0]
  assert.deepEqual(
    d.entries.map((x) => x.value),
    [1470000000, -15000000, 12, 9, 3.2, 1.5, 15.18, 16.57, '—', 71000000],
  )
  assert.equal(
    readOriginals(
      evaluate(p, current),
      d.entries.map((_, index) => ({ doc: d.id, index })),
    ).cells,
    9,
  )
  assert.throws(() => sample([{ ...sheet, unit: 'CAD thousands' }]), /conflicts/)
})
test('A rare passage beyond 128 candidates can be recovered from a repeated clipped title but never from a hidden document', () => {
  const filler =
    'The committee approved the draft minutes for circulation to all departments after review of '
  const p = sample([
    doc(
      Array.from(
        { length: 360 },
        (_, i) => filler + (i === 337 ? 'samphire cobalt' : 'brief ' + i) + '.',
      ).join('\n'),
    ),
    doc(filler + 'samphire cobalt.', 'Hidden'),
  ])
  const visible = { ...current, excluded: [p.docs[1].id] },
    e = evaluate(p, visible)
  const witness = entryKey(p.docs[0], 337),
    hidden = entryKey(p.docs[1], 0),
    q = 'samphire cobalt'
  assert.equal(passageRank(e, q)[0].id, witness)
  assert.equal(
    passageRank(e, q).some((x) => x.id === hidden),
    false,
  )
  const ranked = rerank(e, q, [])
  assert.equal(ranked[0].id, witness)
  const inputs = candidates(e, q, [])
  assert.equal(inputs.ids.length, 128)
  assert.ok(inputs.ids.includes(witness) && !inputs.ids.includes(hidden))
  const run = investigate(p, visible, q)
  assert.equal(run.results[0].id, witness)
  assert.ok(!run.cited.some((r) => r.doc === p.docs[1].id))
  assert.ok(!['Reported', 'Derived'].includes(run.status))
})
