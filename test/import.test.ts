import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asSource, emptyMetadata, limits, parseText } from '../src/engine/ingest.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { cleared, key, makeProject } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { retrieve } from '../src/engine/search.ts'
import { worlds } from '../src/engine/worlds.ts'

const scope = { ...cleared(), known: '2026-12-12', valid: '2026-12-12' }
function project(...texts: string[]) {
  const p = makeProject('p', 'Temporary')
  p.docs = texts.map((text, i) =>
    asSource(parseText(text), {
      ...emptyMetadata(),
      title: 'Note ' + i,
      valid: '2024-01-01',
      known: '2024-01-01',
    }),
  )
  return p
}
test('Text preserves source line, zero, units, signs, currency and identifiers', () => {
  const entries = parseText(
    'Budget: $1,200.60\r\nDelta = -3.1%\nValue is 0.\nCode: 0098\nThe sky behind the store changed color.',
  ).entries
  assert.deepEqual(
    entries.map((e) => e.value),
    [1200.6, -3.1, 0, '0098', 'The sky behind the store changed color.'],
  )
  assert.equal(entries[0].unit, 'USD')
  assert.equal(entries[1].unit, '%')
  assert.equal(entries[2].locator, 'Line 3')
  assert.equal(entries.at(-1)?.prose, true)
  assert.equal(parseText('A: 1\fB: 2', 'PDF').entries[1].locator, 'Page 2 · Line 1')
})
test('CSV accepts quoted fields, multiline cells, wide tables, tabs and explicit zero', () => {
  const tidy = parseText(
    'metric,value,unit\nSales,"1,234",USD\n"Area, total",0,sqft\nComments,"Two\nlines",',
    'CSV',
  )
  assert.equal(tidy.entries[0].value, 1234)
  assert.equal(tidy.entries[1].value, 0)
  assert.equal(tidy.entries[1].label, 'Area, total')
  assert.equal(tidy.entries[2].value, 'Two\nlines')
  assert.equal(parseText('year,Sales,Other\n2024,120,55', 'CSV').entries[1].label, '2024 · Other')
  assert.equal(parseText('key\tvalue\nThings\t42', 'CSV').entries[0].value, 42)
})
test('Import refuses malformed CSV, invalid limits, binary text and date inversions', () => {
  for (const input of ['metric,value\nBroken', 'metric,metric\nName,Value', 'a,b\nbad,3,3', 'a,b\nx,"bad'])
    assert.throws(() => parseText(input, 'CSV'))
  assert.throws(() => parseText('a'.repeat(1_200_001)))
  assert.equal(parseText('One line\n'.repeat(limits.entries)).entries.length, limits.entries)
  assert.throws(() => parseText('One line\n'.repeat(limits.entries + 1)), /6,000/)
  assert.equal(limits.entries, 6000)
  assert.equal(limits.projectEntries, 24000)
  assert.throws(() => parseText('\x00'))
  assert.throws(() =>
    asSource(parseText('Label: 5'), { ...emptyMetadata(), valid: '2025-02-01', until: '2025-01-31' }),
  )
})
test('Collection is atomic, deterministic, bounded and rejects non-HTTPS and credential-bearing URLs', () => {
  const record = { title: 'Test', text: 'Power: 1', valid: '2026-02-01', known: '2026-02-01' }
  const parse = (row: object) =>
    parseCollection(JSON.stringify({ sources: [record, { ...record, ...row }] }))
  assert.deepEqual(parse({}), parse({}))
  for (const url of [
    'http://example.org',
    'https://name:key@example.org/',
    'javascript:alert(1)',
    'file:///etc',
    'data:,test',
  ])
    assert.throws(() => parse({ url }), /Source 2/)
  assert.throws(() => parse({ format: 'html' }))
  assert.throws(() => parse({ owners: 'everyone' }))
  assert.throws(() => parse({ valid: '2026-02-30' }))
  assert.throws(() => parseCollection(JSON.stringify({ sources: Array(201).fill(record) })))
})
test('A conflicting duplicate is not counted as another vote; dependent arithmetic must abstain', () => {
  const p = project('Power: 32 W\nBaseline: 10 W', 'POWER: 32.0 W', 'Power: 33 W')
  const n = evaluate(p, scope).nodes.get(key('Power'))!
  assert.equal(n.refs.length, 3)
  assert.equal(n.status, 'Conflict')
  assert.equal(investigate(p, scope, 'Power minus Baseline').status, 'Conflict')
  assert.equal(
    investigate(p, { ...scope, excluded: [p.docs[2].id] }, 'Power minus Baseline').answer,
    'Result: 22 W',
  )
})
test('Retrieval returns grounded cited values, partial matches, neighboring concepts and abstentions', () => {
  const p = project('Revenue: 60 USD\nBudget: 20 USD\nThe team moved to Lisbon in early spring.')
  const answer = investigate(p, scope, 'Revenue minus Budget')
  assert.equal(answer.answer, 'Result: $40')
  assert.equal(answer.cited.length, 2)
  assert.deepEqual(
    answer.steps.map((x) => x.actor),
    ['Planner', 'Archivist', 'Indexer', 'Retriever', 'Calculator', 'Verifier', 'Independent audit'],
  )
  assert.match(answer.steps.at(-1)!.detail, /1 calculations cross-checked/)
  assert.ok(answer.steps.every((s) => s.ms >= 0))
  assert.equal(investigate(p, scope, 'Tell me about Lisbon').status, 'Matches')
  assert.equal(investigate(p, scope, 'What is the cost of cobalt?').status, 'Unknown')
  assert.equal(retrieve(evaluate(p, scope), 'turnover')[0].id, key('Revenue'))
  assert.equal(investigate(p, scope, 'Sales').answer, 'Revenue: $60')
})
test('All four case questions and exact arithmetic resolve without reading another case', () => {
  for (const p of worlds) {
    const answer = investigate(p, scope, p.question)
    assert.equal(answer.status, 'Derived')
    assert.deepEqual(answer.selected, [p.focus])
    assert.ok(
      answer.cited.length > 0 &&
        answer.cited.every((r) => !!p.docs.find((d) => d.id === r.doc)?.entries[r.index]),
    )
  }
  const p = project('A: 10\nB: 20')
  assert.equal(investigate(p, scope, 'A plus B').answer, 'Result: 30')
  assert.equal(investigate(p, scope, 'A').status, 'Reported')
  assert.equal(investigate(p, scope, 'A plus A').answer, 'Result: 20')
})
