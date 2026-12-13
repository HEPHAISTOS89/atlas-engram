import test from 'node:test'
import assert from 'node:assert/strict'
import { ask } from '../mcp/client.ts'
import { makeProject, cleared } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'

const q = 'Which manufacturer sold Marlowe assets while exports increased and adjusted profit declined?'
const lines = [
  'We completed the sale of Marlowe assets.',
  'Factory exports rose 13%.',
  'Adjusted earnings were down 14%.',
]
function filing(entity: string, rows = lines) {
  return {
    title: entity + ' annual statement',
    entity,
    text: rows.join('\n'),
    known: '2025-05-06',
    valid: '2025-05-06',
  }
}
function build(...sources: ReturnType<typeof filing>[]) {
  const p = makeProject('issuer', 'Independent events')
  p.docs = parseCollection(JSON.stringify({ sources }))
  return p
}
test('Event search · one issuer, one document, all clauses, quoted not certified', () => {
  const p = build(
    filing('Hillside'),
    filing('Lakeside', [...lines.slice(0, 2), 'Adjusted earnings climbed.']),
  )
  for (const question of [
    q,
    'Which company reported falling adjusted earnings, rising exports and the sale of Marlowe assets?',
  ]) {
    const r = ask(p, question)
    assert.equal(r.status, 'Matches')
    assert.match(r.answer, /^Candidate: Hillside\./)
    assert.deepEqual(r.citations.map((c) => c.quote).sort(), [...lines].sort())
    assert.ok(r.statements?.every((s) => s.kind === 'quote' && s.references.length === 1))
  }
})
test('Event search · do not combine unrelated issuers or filings, resolve ties or ignore polarity', () => {
  for (const items of [
    [filing('East', lines.slice(1)), filing('West', lines.slice(0, 1))],
    [filing('North', lines.slice(1)), filing('North', lines.slice(0, 1))],
    [filing('Cross'), filing('Other')],
    [filing('Wrong', ['We denied the sale of Marlowe assets.', ...lines.slice(1)])],
    [filing('Mixed', [lines[0], lines[1], 'Adjusted profits rose as demand fell.'])],
    [filing('Unrelated', ['We completed the sale of Wellington assets.', ...lines.slice(1)])],
  ]) {
    const r = ask(build(...items), q)
    assert.equal(r.status, 'Unknown')
    assert.equal(r.citations.length, 0)
  }
})
test('Event search · the time lens and source withdrawal apply before matching', () => {
  const p = build(filing('Windward'))
  for (const scope of [
    { ...cleared(), known: '2025-05-05' },
    { ...cleared(), excluded: [p.docs[0].id] },
  ]) {
    const r = ask(p, q, scope)
    assert.equal(r.status, 'Unknown')
    assert.equal(r.citations.length, 0)
  }
  assert.equal(ask(p, q.replace('sold', 'did not sell')).status, 'Unknown')
  assert.equal(ask(p, q.replace('exports increased', 'exports increased by 91%')).status, 'Unknown')
})
test('Event search · a plan or forecast is not evidence of a historical result', () => {
  const projections = [
    'We are planning the sale of Marlowe assets.',
    'Exports are forecast to increase by 12%.',
    'Adjusted earnings are expected to decline by 9%.',
  ]
  for (const rows of [
    projections,
    ...lines.map((_, i) => lines.map((l, j) => (i === j ? projections[j] : l))),
  ]) {
    assert.equal(ask(build(filing('Coastal', rows)), q).status, 'Unknown')
  }
})
test('A different company explicitly named as subject does not establish the issuer’s action', () => {
  for (const rows of [
    ['Other Co completed the sale of Marlowe assets.', lines[1], lines[2]],
    [lines[0], lines[1], 'Rival Co adjusted profit declined 9%.'],
  ])
    assert.equal(ask(build(filing('South', rows)), q).status, 'Unknown')
})
