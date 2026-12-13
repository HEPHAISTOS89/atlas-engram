import { independent } from '../src/engine/analysis/audit.ts'
import { investigate } from '../src/engine/investigate.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ask } from '../mcp/client.ts'
import { makeProject, cleared } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { readLeads } from '../mcp/read.ts'

const rows = [
  'Coastal Bank Group Reports First Quarter 2024 Results',
  'First quarter financial highlights, compared with the first quarter last year:',
  'Adjusted net income was $320 million, compared with $452 million.',
  'Our adjusted earnings fell compared with last year.',
  'Gain on sale of Sandstone shares of $600 million ($500 million after tax).',
  'Sale of Sandstone Shares',
  'On April 5, 2024, the Bank sold its investment in Sandstone Holding.',
  'The transaction increased CET1 capital by approximately 121 basis points.',
  'The Coastal Bank and its subsidiaries are collectively known as Coastal Bank Group (“Coastal”).',
]
const doc = {
  title: 'Report',
  entity: 'Coastal Bank Group',
  valid: '2024-05-02',
  known: '2024-05-02',
  text: rows.join('\n'),
}
// Synthetic identity register in a fixture, never used for the live replay.
const register = {
  title: 'Test register',
  entity: 'Mock',
  valid: '2024-04-01',
  known: '2024-04-01',
  url: 'https://www.osfi-bsif.gc.ca/en/test',
  text: 'The following institutions are designated as D-SIBs: North Bank, East Bank, West Bank, South Bank, Lake Bank, and Coastal Bank.\nThe policy applies to Canada’s six largest banks.',
}
function study(input = rows, other = [register] as (typeof doc)[]) {
  const p = makeProject('audited', 'evidence binding')
  p.docs = parseCollection(JSON.stringify({ sources: [{ ...doc, text: input.join('\n') }, ...other] }))
  return p
}
const q =
  'Which Big 6 bank completed a Sandstone divestiture generating an after-tax gain, saw rising CET1 and reported adjusted net income declining year-over-year?'
test('Earnings evidence · sale, after-tax amount, transaction bps, quarterly YoY and membership join; issuer and direction vary', () => {
  const p = study()
  const r = ask(p, q)
  assert.equal(r.status, 'Derived')
  assert.equal(r.statements?.length, 5)
  assert.ok(r.statements?.every((s) => s.references.length))
  assert.match(r.statements![2].body, /\+121 bp/)
  assert.match(r.statements![3].body, /320 million vs. \$452/)
  const other = study(rows.map((x) => x.replace('320', '780').replace('fell', 'rose')))
  assert.equal(ask(other, q.replace('declining', 'rising')).status, 'Derived')
  assert.notEqual(ask(other, q).status, 'Derived')
  assert.equal(
    ask(p, q.replace('Big 6 bank', 'company').replace(', saw rising CET1', '')).status,
    'Derived',
  )
})
test('Earnings evidence · removing any required receipt, reversing directions, stale peer or adding a correction prevents a conclusion', () => {
  const p = study()
  for (const i of [1, 2, 4, 5, 6, 7, 8])
    assert.notEqual(ask(study(rows.filter((_, j) => j !== i)), q).status, 'Derived', 'missing ' + i)
  for (const changed of [
    ['quarter last year', 'quarter last month'],
    ['million, compared', 'billion, compared'],
    ['increased', 'decreased'],
    ['investme', 'proposed investme'],
    ['after tax', 'before tax'],
    ['by approximately 121', 'by approximately 0'],
  ])
    assert.notEqual(ask(study(rows.map((x) => x.replace(changed[0], changed[1]))), q).status, 'Derived')
  for (const other of [
    { ...register, text: register.text.split('\n')[0] },
    { ...register, known: '2024-08-01' },
    { ...register, url: 'https://example.com/' },
    { ...register, text: register.text.replace('Coastal', 'Coast') },
  ])
    assert.notEqual(ask(study(rows, [other]), q).status, 'Derived')
  const corrected = study(rows, [
    register,
    {
      ...doc,
      title: 'Update',
      text: 'Correction: our previous statement on adjusted net income was incorrect.',
    },
  ])
  assert.notEqual(ask(corrected, q).status, 'Derived')
  assert.notEqual(ask(p, q, { ...cleared(), excluded: [p.docs[1].id] }).status, 'Derived')
  for (const extra of [' in 2020', ' despite a dividend cut', ' by 70%'])
    assert.notEqual(ask(p, q.slice(0, -1) + extra + '?').status, 'Derived')
})
test('MCP reading · unverified spans are literal slices; no promotion or revival of an abstention', async () => {
  const r = ask(
    study(['The headquarters of the company is in Stockholm, Sweden.'], []),
    'Where is the headquarters of the company?',
  )
  assert.equal(r.status, 'Matches')
  const leads = await readLeads(r)
  assert.match(leads[0]?.span || '', /Stockholm/)
  assert.equal(leads[0].span, r.citations[leads[0].reference - 1].quote.slice(leads[0].from, leads[0].to))
  assert.equal(r.status, 'Matches')
  assert.deepEqual(await readLeads({ ...r, status: 'Unknown' }), [])
})

test('The second reader distinguishes gross from after-tax, direction, order and scale', () => {
  const p = study()
  const res = investigate(p, cleared(), q)
  const e = evaluate(p)
  const a = independent(e, res)
  assert.equal(a.disclosures, 4)
  for (const [i, from, to] of [
    [1, '500', '600'],
    [2, '+121', '-121'],
    [3, '320', '452'],
    [3, 'million', 'billion'],
    [3, 'lower', 'higher'],
  ] as const) {
    const changed = structuredClone(res)
    const claim = changed.report![i]
    assert.ok(claim.body.includes(from))
    claim.body = claim.body.replace(from, to)
    assert.equal(independent(e, changed).ok, false)
  }
  assert.notEqual(ask(study(rows.map((s) => s.replace('320', '3,20'))), q).status, 'Derived')
})
