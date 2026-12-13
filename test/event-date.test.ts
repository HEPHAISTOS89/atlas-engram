import test from 'node:test'
import assert from 'node:assert/strict'
import { ask } from '../mcp/client.ts'
import { makeProject, cleared } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
function build(...text: string[]) {
  const project = makeProject('acquisitions', 'Event timing')
  project.docs = parseCollection(
    JSON.stringify({
      sources: text.map((t, i) => ({
        title: 'Release ' + i,
        text: t,
        entity: 'Coastal Goods',
        known: '2025-03-20',
        valid: '2025-02-01',
      })),
    }),
  )
  return project
}
const stamp = 'February 14, 2025'
const clue = '• Acquisition of Highlands Co completed on ' + stamp + '.'
const q = 'When did Coastal Goods complete its acquisition of Highlands Co?'
test('Dates · same-line quote, complete parties, no fiscal or announcement date', () => {
  const p = build('Acquisition of Highlands Co announced on January 3, 2025.\n' + clue)
  const r = ask(p, q)
  assert.equal(r.status, 'Reported')
  assert.equal(r.answer, stamp)
  assert.deepEqual(
    r.citations.map((c) => c.quote),
    [clue],
  )
  assert.equal(ask(p, q.replace('Coastal Goods', 'Coast')).status, 'Unknown')
  assert.equal(ask(p, q.replace('Highlands Co', 'Highlands')).status, 'Unknown')
  for (const s of [{ known: '2025-03-19' }, { valid: '2025-02-10' }, { excluded: [p.docs[0].id] }])
    assert.equal(ask(p, q, { ...cleared(), ...s }).status, 'Unknown')
})
test('Dates · refuse forecasts, invalid calendar dates, mismatched parties or retractions', () => {
  for (const line of [
    'not completed',
    'expected to be completed',
    'announced',
    'may be completed',
    'reported to be closed',
    'terminated',
  ]
    .map((t) => clue.replace('completed', t))
    .concat([
      clue.replace('14', '31'),
      clue.replace('February', 'June'),
      clue.replace('.', '?'),
      clue.replace('.', ' but subsequently cancelled.'),
      'Rival ' + clue.slice(2),
    ]))
    assert.equal(ask(build(line), q).status, 'Unknown', line)
})
test('Dates · retain both sources on disagreement; source withdrawal restores a unique date', () => {
  const p = build(clue, 'Coastal Goods closed its acquisition of Highlands Co on February 15, 2025.')
  const r = ask(p, q)
  assert.equal(r.status, 'Conflict')
  assert.equal(r.citations.length, 2)
  assert.equal(ask(p, q, { ...cleared(), excluded: [p.docs[1].id] }).answer, stamp)
})
test('Rebuttals bind both parties and respect time, including a later filing', () => {
  const denial =
    'Correction: the previous statement was retracted. The acquisition of Highlands Co did not close on February 14, 2025.'
  for (const doc of [build(clue, denial), build(clue + '\n' + denial), build(denial, clue)]) {
    const answer = ask(doc, q)
    assert.equal(answer.status, 'Conflict')
    assert.equal(answer.citations.length, 2)
    assert.match(answer.answer, /disputed/)
  }
  const p = build(clue, denial)
  p.docs[1].known = '2025-04-01'
  assert.equal(ask(p, q, { ...cleared(), known: '2025-03-25' }).status, 'Reported')
  assert.equal(ask(p, q, { ...cleared(), known: '2025-04-01' }).status, 'Conflict')
  assert.equal(ask(build(denial), q).status, 'Unknown')
  assert.equal(
    ask(build(clue, denial.replace('Highlands Co', 'Highlands Coalition')), q).status,
    'Reported',
  )
})
test('Events · source must define the alias, wrap the target on this page and predate the cutoff', () => {
  const body =
    'Blue Wave Inc. (together with its subsidiaries, the\n“Company” or “BWI”) is an independent firm.\fOn March 3, 2025, BWI acquired Juniper,\nIncorporated (“Juniper”), pursuant to an\nagreement announced in 2024.'
  const query = 'When did Blue Wave Inc. complete its acquisition of Juniper, Incorporated?'
  function run(text: string, question = query) {
    const p = makeProject('events', 'Reports')
    p.docs = parseCollection(
      JSON.stringify({
        sources: [
          {
            title: 'Blue Wave Inc. · 2025',
            text,
            entity: 'Blue Wave Inc.',
            format: 'PDF',
            valid: '2025-03-31',
            known: '2025-03-31',
          },
        ],
      }),
    )
    return ask(p, question)
  }
  const result = run(body)
  assert.equal(result.answer, 'March 3, 2025')
  assert.equal(result.citations.length, 4)
  for (const s of [
    body.replace('“BWI”', '“Different”'),
    body.replace(',\nIncorporated', ',\fIncorporated'),
    body.replace('acquired', 'expected to acquire'),
    body.replace('March', 'August'),
    body.replace('acquired', 'did not acquire'),
    body.replace('Incorporated', 'Company'),
  ])
    assert.equal(run(s).status, 'Unknown', s)
  assert.equal(run(body, query.replace(', Incorporated', '')).status, 'Unknown')
})
test('Events · distinguish an actual acquisition from a discussion of an announced deal', () => {
  const intro =
    'Notice—Willow Group, a public company, together with its consolidated subsidiaries (collectively "Willow" or the "Company"), is active in retail.'
  const deal =
    'On March 2, 2025, Willow completed its previously announced acquisition ("Acquisition") of Arbor LLC ("Arbor").'
  const request = 'When did Willow Group close the acquisition of Arbor LLC?'
  const run = (heading: string, action: string) => {
    const p = makeProject('issuer', 'Consolidation')
    p.docs = parseCollection(
      JSON.stringify({
        sources: [
          {
            title: 'Press',
            entity: 'Willow Group',
            known: '2025-07-01',
            valid: '2025-06-30',
            text: heading + '\n' + action,
          },
        ],
      }),
    )
    return ask(p, request)
  }
  assert.equal(run(intro, deal).answer, 'March 2, 2025')
  for (const t of [
    deal.replace('completed', 'announced'),
    deal.replace('Willow', 'Other'),
    deal.replace('Arbor LLC', 'Arbor LLC North'),
    deal.replace('completed', 'expects to complete'),
    deal.replace('completed', 'did not complete'),
  ])
    assert.equal(run(intro, t).status, 'Unknown')
  assert.equal(run(intro.replace('Willow Group', 'Other Group'), deal).status, 'Unknown')
})
