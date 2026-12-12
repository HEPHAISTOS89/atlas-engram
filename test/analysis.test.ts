import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate, runState } from '../src/engine/investigate.ts'
import {
  cleared,
  entryKey,
  key,
  makeProject,
  type Project,
  type Run,
  type Scope,
} from '../src/engine/model.ts'
import { challenge, verifyReview } from '../src/engine/review.ts'
import { worlds } from '../src/engine/worlds.ts'

// These fixtures intentionally have neither authored questions nor saved calculations.
const portfolio = (file: string) => ({
  ...makeProject('blind', 'Independent archive'),
  docs: parseCollection(
    readFileSync(new URL('../research/' + file + '.atlas.json', import.meta.url), 'utf8'),
  ),
})
function archive(...texts: string[]): Project {
  return {
    ...makeProject('local', 'Observations'),
    docs: parseCollection(
      JSON.stringify({
        sources: texts.map((text, i) => ({
          title: 'Record ' + i,
          text,
          valid: '2025-01-01',
          known: '2025-01-0' + (i + 1),
        })),
      }),
    ),
  }
}
const scope: Scope = { ...cleared(), known: '2026-12-12', valid: '2026-12-12' }
function traceable(p: Project, r: Run) {
  const e = evaluate(p, r.scope)
  for (const s of r.report || []) {
    if (s.kind !== 'gap') assert.ok(s.refs.length, 'Unsupported ' + s.title)
    for (const ref of s.refs) {
      assert.ok(r.cited.some((c) => c.doc === ref.doc && c.index === ref.index))
      const d = e.byId.get(ref.doc)!
      assert.equal(e.state.get(ref.doc), 'Available')
      assert.ok(d.entries[ref.index].quote.length)
    }
  }
}
test('Unscripted financial comparison, FY boundaries, attributed excerpt and missing executive evidence', () => {
  const p = portfolio('issuers')
  const q =
    'Over the last five years, which companies increased their R&D spending significantly faster than their revenue, and what explanations did their executives provide for this divergence?'
  const steps: string[] = []
  const r = investigate(p, scope, q, (t) => steps.push(t.actor))
  assert.equal(p.rules.length, 0)
  assert.equal(r.status, 'Derived')
  assert.match(r.answer, /2 of 3 comparable series: Alphabet, Apple/)
  assert.match(r.answer, /significance requires/)
  assert.match(r.answer, /Partial-period context/)
  assert.deepEqual(
    steps,
    r.steps.map((s) => s.actor),
  )
  assert.ok(steps.includes('Attribution'))
  const c = r.report!.filter((s) => s.kind === 'calculation')
  assert.equal(c.length, 3)
  assert.deepEqual(
    c.find((s) => s.title.startsWith('Apple'))!.series!.map((s) => [s.label, s.start, s.end]),
    [
      ['R&D', 18752000000, 34550000000],
      ['Revenue', 274515000000, 416161000000],
    ],
  )
  const executive = r.report!.find((s) => s.title.includes('Management statement'))!
  assert.match(executive.title, /Q4 FY2025/)
  assert.match(executive.body, /compensation and depreciation/)
  assert.ok(r.report!.some((s) => s.kind === 'gap' && s.title === 'Apple'))
  assert.equal(r.cited.length, 14)
  traceable(p, r)
})
test('Equivalent phrasings discover a calculation without consulting a pre-written rule', () => {
  const p = { ...worlds[0], rules: [], question: '' }
  for (const question of [
    'Which grew faster in 2026, revenue or R&D?',
    'Was Apple’s year-over-year research spending growth higher than its sales growth in fiscal 2026?',
    'Did research and development expenditures outpace sales from FY2025 to FY2026?',
    'Compare the growth of Apple turnover and research spending from 2025 through 2026.',
  ]) {
    const r = investigate(p, scope, question)
    assert.equal(r.status, 'Derived', question)
    assert.match(r.answer, /32\.4602%/)
    assert.match(r.answer, /15\.0598%/)
    assert.match(r.answer, /R&D had the higher rate by 17\.4004 pp/)
    assert.equal(r.cited.length, 4)
    assert.ok(!r.steps.some((s) => s.actor === 'Attribution'))
    traceable(p, r)
  }
  const why = investigate(p, scope, 'Why did Apple increase R&D in FY2026?')
  assert.equal(why.status, 'Unknown')
  assert.ok(why.report!.some((s) => s.kind === 'gap' && !s.refs.length))
  assert.ok(!why.report!.some((s) => s.kind === 'quote'))
})
test('Generic numeric fields, newly generated labels and data; rate direction is not tied to metric ordering', () => {
  for (let i = 0; i < 24; i++) {
    const name = 'Grid ' + (150 + i)
    const a = 70 + i * 2,
      b = 105 - i
    const p = archive(
      name + ' yield 2024: 100 W\nLoad 2024: 100 W',
      name + ' yield 2025: ' + a + ' W\nLoad 2025: ' + b + ' W',
    )
    const r = investigate(p, scope, 'Which grew faster in 2025, Load or ' + name + ' yield?')
    assert.equal(r.status, 'Derived')
    assert.ok(r.answer.includes((a > b ? name + ' yield' : 'Load') + ' had the higher rate'))
    assert.equal(r.cited.length, 4)
    traceable(p, r)
  }
})
test('Sector transfer and quarter isolation; calendar numbers do not imply a fiscal year level', () => {
  const p = portfolio('transfer')
  const r = investigate(p, scope, 'Which grew faster between 2023 and 2025, revenue or R&D?')
  assert.equal(r.status, 'Derived')
  assert.match(r.answer, /Revenue 8\.1444% vs\. R&D -48\.2853%/)
  traceable(p, r)
  const quarter = portfolio('quarter')
  const q = investigate(quarter, scope, 'Which grew faster in Q1 FY2026, sales or R&D?')
  assert.match(q.answer, /18\.431% vs\. R&D 7\.9799%/)
  assert.ok(q.cited.every((ref) => quarter.docs[0].entries[ref.index].period?.startsWith('Q1')))
  assert.equal(investigate(quarter, scope, 'What was annual revenue in FY2026?').status, 'Unknown')
  assert.equal(
    investigate(quarter, scope, 'What was sales growth from Q1 FY2025 to Q2 FY2026?').status,
    'Unknown',
  )
})
test('Respect thresholds, rate versus level, ratio direction, and cross-issuer summation', () => {
  const p = portfolio('issuers')
  const ask = (q: string) => investigate(p, scope, q)
  const r = ask(
    'Which firms grew R&D at least 10 percentage points faster than revenue between 2020 and 2025?',
  )
  assert.match(r.answer, /1 of 3 comparable series: Apple/)
  assert.match(ask('Which company had the fastest revenue growth from 2020 to 2025?').answer, /Alphabet/)
  assert.match(
    ask('What percentage of Apple revenue was Microsoft revenue in 2025?').answer,
    /Microsoft · Revenue FY2025 as a share of Apple · Revenue FY2025/,
  )
  assert.match(ask('Rank the companies by net income in FY2025.').answer, /Alphabet/)
  assert.match(ask('What share of revenue went to R&D at Microsoft in 2025?').answer, /11\.5319%/)
  assert.match(ask('What was Microsoft’s R&D intensity in 2025?').answer, /11\.5319%/)
  assert.match(
    ask('Which companies grew R&D as a share of sales over the last 5 years?').answer,
    /2 of 3 comparable series: Alphabet, Apple/,
  )
  assert.match(
    ask('What was the CAGR for revenue at Apple in the last five years?').answer,
    /8\.6774% CAGR/,
  )
  assert.match(ask('What is the sum of Apple and Microsoft’s R&D in 2025?').answer, /\$67,038,000,000/)
})
test('Unsupported qualifiers, omitted issuer, missing period, reversed range and absent sources only permit abstention', () => {
  const p = portfolio('issuers')
  for (const q of [
    'What were the 2024 sales of Contoso?',
    'What was net income in 2024?',
    'Which grew faster in 2025, Apple organic revenue or R&D?',
    'What was Apple revenue before 2025?',
    'Compare Apple quarterly revenue and R&D in 2024.',
    'Revenue growth from 2026 to 2024',
    'Which company increased software revenue in 2028?',
  ])
    assert.equal(investigate(p, scope, q).status, 'Unknown', q)
  for (const baseline of ['0 USD', '-13 USD', '13 EUR']) {
    const data = archive('Components 2024: ' + baseline, 'Components 2025: 20 USD')
    assert.equal(investigate(data, scope, 'How did components change from 2024 to 2025?').status, 'Unknown')
  }
  const data = archive('Units: 48')
  data.docs[0].entries[0].quote = ''
  assert.equal(investigate(data, scope, 'Units').status, 'Unknown')
})
test('A polarity conflict is not resolved by duplicate witnesses, similarity or rhetorical framing', () => {
  const p = archive(
    'Project Orion remains active.',
    'Project Orion has been discontinued.',
    'Project Orion is still active.',
  )
  for (const q of [
    'Which documents disagree about Project Orion?',
    'Is Orion active?',
    'What is Project Orion’s status?',
  ]) {
    const r = investigate(p, scope, q, undefined, [{ id: key('Project Orion · Active'), score: 1 }])
    assert.equal(r.status, 'Conflict')
    assert.equal(r.cited.length, 3)
    assert.ok(r.report!.some((s) => s.body.includes('Yes vs. No')))
    traceable(p, r)
  }
  const old = investigate(p, { ...scope, known: '2025-01-01' }, 'Is Project Orion active?')
  assert.equal(old.status, 'Reported')
  assert.match(old.answer, /Active: Yes/)
  assert.equal(old.cited.length, 1)
})
test('Evidence under contested numeric inputs, absence, time travel and alternate interventions', () => {
  const p = { ...worlds[0], rules: [] }
  const question = 'Which grew faster in 2026, revenue or R&D?'
  const run = investigate(p, scope, question)
  const simulated = {
    ...scope,
    intervention: { field: key('R&D FY2026'), value: 34550000000, action: 'replace' as const },
  }
  const r = investigate(p, simulated, question)
  assert.match(r.answer, /Simulated/)
  assert.match(r.answer, /Revenue had the higher rate/)
  assert.equal(r.report![0].kind, 'inference')
  assert.equal(runState(evaluate(p, scope), r), 'Invalidated')
  assert.equal(runState(evaluate(p, { ...scope, recorded: '2025-01-01' }), run), 'Different scope')
  const dispute = investigate(
    p,
    { ...simulated, intervention: { ...simulated.intervention, action: 'dispute' } },
    question,
  )
  assert.equal(dispute.status, 'Conflict')
  for (const stale of [{ known: '2026-11-02' }, { excluded: ['d:2026'] }, { absent: ['Leah Park'] }]) {
    const uncertain = investigate(p, { ...scope, ...stale }, question)
    assert.equal(uncertain.status, 'Unknown')
    assert.ok(uncertain.cited.every((ref) => ref.doc !== 'd:2026'))
    assert.ok(!JSON.stringify(uncertain.report).includes('45765000000'))
    traceable(p, uncertain)
  }
})
test('Replayed specialist proposals are bound to the original question, experiment, time and support', () => {
  const p = portfolio('issuers')
  const r = investigate(
    p,
    scope,
    'Which companies grew R&D faster than revenue from 2020 to 2025, and why?',
  )
  for (const kind of ['chronology', 'withdrawal'] as const) {
    const b = { project: p, run: r, kind }
    const review = challenge(b)
    assert.ok(review.scenario)
    assert.ok(review.effect)
    assert.ok(verifyReview(b, review))
    assert.equal(verifyReview(b, { ...review, scenario: undefined, effect: undefined, changed: [] }), false)
    assert.equal(
      verifyReview(b, { ...review, effect: review.effect === 'blocked' ? 'answer' : 'blocked' }),
      false,
    )
    for (const injection of [
      { recorded: '2025-01-01' },
      { handoffs: [{ doc: 'd:x', owner: 'Nora' }] },
      { intervention: { field: r.selected[0], value: 100, action: 'replace' as const } },
    ]) {
      assert.equal(verifyReview(b, { ...review, scenario: { ...review.scenario!, ...injection } }), false)
    }
  }
  const data = archive('Temperature 2023: 17 C', 'Temperature 2024: 21 C')
  const run = investigate(data, scope, 'Temperature growth from 2023 to 2024')
  assert.equal(challenge({ project: data, run, kind: 'withdrawal' }).effect, 'blocked')
})
test('A neural-only paraphrase is an extract, not a fact. Hidden or invalid hits never enter the response.', () => {
  const p = archive(
    'Her team relocated to a quiet mountain valley.',
    'The group chose a coastal hamlet instead.',
  )
  const ids = p.docs.map((d) => entryKey(d, 0))
  const hits = [
    { id: 'bogus', score: 1 },
    { id: ids[0], score: 0.83 },
    { id: ids[1], score: 0.99 },
    { id: ids[0], score: Infinity },
  ]
  const r = investigate(p, { ...scope, excluded: [p.docs[1].id] }, 'Countryside office?', undefined, hits)
  assert.equal(r.status, 'Matches')
  assert.equal(r.results[0].neural, 0.83)
  assert.deepEqual(r.selected, [ids[0]])
  assert.equal(r.report![0].kind, 'quote')
  assert.ok(!JSON.stringify(r).includes('coastal'))
  traceable(p, r)
})
test('Ask for a specific speaker or an explanation for the winning measure, not generic co-occurrences', () => {
  const p = portfolio('issuers')
  const ask = (q: string) => investigate(p, scope, q)
  const cfo = ask('What did the CFO say about Alphabet research & development in 2025?')
  assert.equal(cfo.status, 'Matches')
  assert.ok(cfo.report!.some((x) => x.kind === 'quote' && x.title.includes('Q4 FY2025')))
  assert.equal(
    ask('What did the chief financial officer say about Alphabet R&D in 2025?').status,
    'Matches',
  )
  const ceo = ask('What did the CEO say about Alphabet research & development in 2025?')
  assert.equal(ceo.status, 'Unknown')
  assert.ok(!ceo.report!.some((x) => x.kind === 'quote'))
  const leader = ask('Which grew faster at Apple in 2025, revenue or R&D and why?')
  assert.equal(leader.status, 'Derived')
  const excerpt = leader.report!.find((x) => x.kind === 'quote')!
  assert.match(excerpt.title, /R&D/)
  assert.ok(excerpt.refs.every((ref) => p.docs.find((doc) => doc.id === ref.doc)!.title.includes('FY2025')))
  const premise = ask('Why did Apple revenue grow faster than R&D from 2020 to 2025?')
  assert.equal(premise.status, 'Unknown')
  assert.match(premise.answer, /premise/)
  assert.ok(!premise.report!.some((x) => x.kind === 'quote'))
  for (const q of [
    'Why did Apple R&D decline during 2025?',
    'Why did Apple increase R&D in fiscal year 2024?',
  ]) {
    const r = ask(q)
    assert.equal(r.status, 'Unknown')
    assert.ok(!r.report!.some((x) => x.kind === 'quote'))
  }
  const excluded = excerpt.refs.map((r) => r.doc)
  const noQuote = investigate(p, { ...scope, excluded }, 'Why did Apple increase R&D in 2025?')
  assert.equal(noQuote.status, 'Unknown')
  assert.ok(noQuote.cited.every((r) => !excluded.includes(r.doc)))
  assert.ok(!noQuote.report!.some((x) => x.kind === 'quote'))
  for (const bad of [
    'The CFO expects R&D to increase because of higher demand in 2025.',
    'Other expenses increased because of R&D in FY2025.',
    'R&D expenses grew, but sales rose due to improved efficiency in 2025.',
    'R&D expenses were driven by headcount increases at Microsoft in 2025.',
    'R&D expenses did not rise because of outside sales in 2025.',
  ]) {
    const copy = structuredClone(p)
    copy.docs.find((doc) => doc.id === excluded[0])!.entries[excerpt.refs[0].index].quote = bad
    const r = investigate(copy, scope, 'Why did Apple increase R&D in 2025?')
    assert.equal(r.status, 'Unknown', bad)
    assert.ok(!r.report!.some((x) => x.kind === 'quote'), bad)
  }
  traceable(p, leader)
})
test('Quarter names, incomplete comparisons, incompatible time bases, and unsupported restrictions', () => {
  const p = portfolio('quarter')
  const q = investigate(
    p,
    scope,
    'What was Microsoft sales growth during the first quarter of fiscal 2026?',
  )
  assert.equal(q.status, 'Derived')
  assert.match(q.answer, /18\.431%/)
  const annual = portfolio('issuers')
  for (const unsupported of [
    'What was Apple revenue in the first quarter of 2025?',
    'Was Apple revenue higher in 2025?',
    'What is the highest Apple revenue in FY2025?',
    'What was Apple revenue in the last year?',
    'What was the absolute change in Apple revenue in 2025?',
    'Which company spent more on R&D between 2021 and 2024?',
    'What was Apple revenue after FY2025?',
  ])
    assert.equal(investigate(annual, scope, unsupported).status, 'Unknown', unsupported)
  assert.equal(investigate(p, scope, 'What was annual revenue in Q1 FY2026?').status, 'Unknown')
  assert.match(
    investigate(annual, scope, 'Which firm spent more on R&D in 2025?').answer,
    /Highest among comparable series: Alphabet/,
  )
})
test('Relative rates, percentage point thresholds, ties and negative changes use unrounded endpoints', () => {
  const p = archive(
    'East · Output FY2024: 100 W\nEast · Demand FY2024: 200 W\nWest · Output FY2024: 100 W\nWest · Demand FY2024: 200 W',
    'East · Output FY2025: 128 W\nEast · Demand FY2025: 236 W\nWest · Output FY2025: 90 W\nWest · Demand FY2025: 120 W',
  )
  for (const [threshold, expected] of [
    ['at least', '1 of 2'],
    ['more than', '0 of 2'],
  ]) {
    const r = investigate(
      p,
      scope,
      'Which companies increased output ' +
        threshold +
        ' 10 percentage points faster than demand from 2024 to 2025?',
    )
    assert.equal(r.status, 'Derived')
    assert.ok(r.answer.includes(expected), r.answer)
    assert.ok(!r.answer.includes('West'))
    const series = r.report!.flatMap((x) => x.series || [])
    assert.equal(series.length, 4)
    for (const point of series)
      assert.ok(Math.abs(point.percent - 100 * (point.end / point.start - 1)) < 1e-10)
    traceable(p, r)
  }
  const same = archive('Labels 2024: 30\nOrders 2024: 300', 'Labels 2025: 33\nOrders 2025: 330')
  const tie = investigate(same, scope, 'Did labels grow faster than orders in FY2025?')
  assert.match(tie.answer, /two rates were equal/)
})
test('No dangling references when an answer exceeds the citation budget', () => {
  const p = archive('Altitude: 350 m')
  const source = p.docs[0]
  p.docs = Array.from({ length: 41 }, (_, i) => ({ ...source, id: 'd:' + i }))
  const r = investigate(p, scope, 'Altitude')
  assert.equal(r.status, 'Unknown')
  assert.match(r.answer, /40 citations/)
  assert.equal(r.cited.length, 0)
  assert.equal(r.report!.length, 0)
})

test('Management vs. ledger · contradict only the same measure, company, basis and interval', () => {
  const p = portfolio('issuers')
  const statement = 'The CEO said R&D fell year-over-year in fiscal 2025 due to delays in hiring.'
  const probe = (body: string, title = 'Apple · CEO statement FY2025') => {
    const copy = structuredClone(p)
    copy.docs.push({
      ...parseCollection(
        JSON.stringify({ sources: [{ title, known: '2026-02-01', valid: '2025-12-31', text: body }] }),
      )[0],
      id: 'd:account',
    })
    return [
      copy,
      investigate(copy, scope, 'How did Apple R&D change from 2024 to 2025 and what did the CEO say?'),
    ] as const
  }
  const [copy, run] = probe(statement)
  traceable(copy, run)
  assert.equal(run.status, 'Conflict', run.answer)
  assert.ok(run.report?.some((s) => s.kind === 'conflict' && s.refs.length === 3))
  assert.ok(run.report?.some((s) => s.kind === 'quote' && s.body === statement))
  for (const [body, title] of [
    [statement.replace('fell', 'rose')],
    [statement.replace('R&D', 'adjusted R&D')],
    [statement.replace('year-over-year', 'slightly')],
    [statement, 'Apple · Q4 FY2025 CEO statement'],
    [statement, 'Alphabet · CEO statement FY2025'],
  ])
    assert.notEqual(probe(body, title)[1].status, 'Conflict')
})

test('Adaptive retrieval follows an explicit two-hop lead, but never guesses a title, loops or reads the future', () => {
  const project = archive(
    'For stone provenance, see [[Catalogue Z]].',
    'Refer to "Register W".',
    'These samples were collected in Plovdiv. See [[Notebook]].',
  )
  const [one, two, three] = project.docs
  one.title = 'Notebook'
  two.title = 'Catalogue Z'
  three.title = 'Register W'
  const ask = (p: Project, known = '2026-01-01') =>
    investigate(p, { ...scope, known }, 'Where is the stone provenance documented?')
  const run = ask(project)
  traceable(project, run)
  assert.equal(run.status, 'Matches')
  assert.deepEqual(
    run.cited.map((r) => r.doc),
    [one.id, two.id, three.id],
  )
  assert.equal(run.steps.filter((s) => s.actor === 'Follow reference').length, 2)
  assert.ok(run.report?.some((s) => s.body.includes('Plovdiv') && s.title.includes('via Catalogue Z')))
  assert.equal(
    ask(project, '2025-01-02').cited.some((r) => r.doc === three.id),
    false,
  )
  const copy = { ...project, docs: [...project.docs, { ...two, id: 'd:copy' }] }
  assert.ok(!ask(copy).steps.some((s) => s.actor === 'Follow reference'))
})
