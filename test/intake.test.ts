import { randomBytes, randomInt } from 'node:crypto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseText, asSource, emptyMetadata } from '../src/engine/ingest.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { key, makeProject } from '../src/engine/model.ts'

function lookup(text: string, label: string, format: 'CSV' | 'Text' | 'Markdown' | 'PDF' = 'Text') {
  const entries = parseText(text, format).entries
  const item = entries.find((e) => e.label === label && !e.prose)
  assert.ok(item, 'Missing ' + label + ' among ' + JSON.stringify(entries.map((e) => e.label)))
  return item
}

test('Intake · unknown financial prose, magnitude scale, issuer and exact source locations', () => {
  const text =
    'In fiscal 2024, Juniper Valley Inc. reported net sales of $1.015 billion and research and development expenses of $36.25 million.'
  const revenue = lookup(text, 'Juniper Valley · Revenue FY2024')
  assert.equal(revenue.value, 1015000000)
  assert.equal(revenue.entity, 'Juniper Valley')
  assert.equal(revenue.metric, 'Revenue')
  assert.equal(revenue.period, 'FY2024')
  assert.equal(revenue.unit, 'USD')
  assert.equal(revenue.assertion, 'measure')
  const cost = lookup('Introduction\fA section\n' + text, 'Juniper Valley · R&D FY2024', 'PDF')
  assert.equal(cost.value, 36250000)
  assert.equal(cost.quote, text)
  assert.match(cost.locator, /Page 2 · Line 2/)
})
test('Intake · monetary parser refuses mixed and malformed values and preserves IDs', () => {
  const entries = parseText(
    'Turnover: €1.2 billion\nLoss: ($350,000)\nBudget: -£25.002m\nRate: 8.6%\nLabel: 0055\nMixed: EUR 123 USD\nWeight: 2 m\nDash: —\nBig: $9,007,199,254,740,993\nBroken: $2,36 million',
  ).entries
  assert.deepEqual(
    entries.map((e) => e.value),
    [
      1200000000,
      -350000,
      -25002000,
      8.6,
      '0055',
      'EUR 123 USD',
      2,
      '—',
      '$9,007,199,254,740,993',
      '$2,36 million',
    ],
  )
  assert.deepEqual(
    entries.slice(0, 4).map((e) => e.unit),
    ['EUR', 'USD', 'GBP', '%'],
  )
  assert.equal(entries[6].unit, 'm')
})
test('Intake · explicit year and issuer metadata resolve series, preserving adjacent causes', () => {
  const text =
    'Company: Elm & Ash Corp.\nFiscal Year: 2025\nRevenue reached USD 152 million. We spent $5.2 million on research and development because of new product launches.'
  assert.equal(lookup(text, 'Elm & Ash · Revenue FY2025').value, 152000000)
  const rd = lookup(text, 'Elm & Ash · R&D FY2025')
  assert.equal(rd.value, 5200000)
  assert.ok(rd.quote.includes('because of new product launches.'))
})
test('Intake · annual vs quarterly vs projections and deltas, no invented point estimates', () => {
  const unknown = [
    'In fiscal 2024, the team forecasts revenue of $340 million.',
    'Revenue could reach $38 billion by FY2026.',
    'In 2024, revenue increased by $19 million.',
    'R&D as a percentage of sales was 17% in 2024.',
    'In 2025, net income was between $12 million and $18 million.',
    'Revenue is estimated at $12,45 million in 2023.',
    'In 2025, adjusted net income was $5 billion.',
    'For FY2020, management is aiming for revenue of $20 million.',
  ]
  for (const text of unknown)
    assert.ok(!parseText(text).entries.some((e) => typeof e.value === 'number'), text)
  const quarter = lookup('In Q2 2025, revenue reached $31 million.', 'Revenue Q2 FY2025')
  assert.equal(lookup('Revenue FY2025 reached $126 million.', 'Revenue FY2025').value, 126000000)
  assert.equal(quarter.value, 31000000)
  assert.equal(quarter.period, 'Q2 FY2025')
})
test('Intake · paired periods in one financial sentence keep amounts and dates aligned', () => {
  const text = 'Mango Labs reported revenue of $210 million in FY2024 compared with $185 million in FY2023.'
  assert.equal(lookup(text, 'Mango Labs · Revenue FY2024').value, 210000000)
  assert.equal(lookup(text, 'Mango Labs · Revenue FY2023').value, 185000000)
})
test('Intake · issuer and time-aware tables in both orientations, original CSV quotes', () => {
  const tidy =
    'Entity,Year,Metric,Value,Unit\n"Northbridge, Inc.",2023,Net sales,"1,200",USD millions\nHundred Oaks,2025,R&D,7.52,EUR million'
  const a = lookup(tidy, 'Northbridge · Revenue FY2023', 'CSV')
  assert.equal(a.value, 1200000000)
  assert.equal(a.unit, 'USD')
  assert.equal(a.quote, tidy.split('\n')[1])
  assert.match(a.locator, /Record 2 · Value/)
  assert.equal(lookup(tidy, 'Hundred Oaks · R&D FY2025', 'CSV').value, 7520000)
  const horizontal =
    'Company\tFiscal Year\tRevenue ($ millions)\tR&D (USD millions)\nNew Field\t2023\t381.9\t24\nNew Field\t2024\t422\t0'
  assert.equal(lookup(horizontal, 'New Field · Revenue FY2023', 'CSV').value, 381900000)
  assert.equal(lookup(horizontal, 'New Field · R&D FY2024', 'CSV').value, 0)
  const vertical = 'Metric,FY 2023,FY2024\nR&D,$1.1m,$3.1m\nRevenue,$21m,$27m'
  assert.equal(lookup(vertical, 'R&D FY2024', 'CSV').value, 3100000)
  assert.equal(lookup(vertical, 'Revenue FY2023', 'CSV').value, 21000000)
})
test('Intake · markdown and extracted statement rows preserve column alignment, note and page', () => {
  const md =
    'Issuer: Ember Labs\nAmounts in USD millions\n| Metric | 2024 | 2023 |\n| --- | ---: | ---: |\n| Total revenue | 5,030 | 4,101 |\n| Net income | (68) | 18 |'
  const amount = lookup(md, 'Ember Labs · Net income FY2024', 'Markdown')
  assert.equal(amount.value, -68000000)
  assert.equal(amount.unit, 'USD')
  assert.equal(amount.quote, '| Net income | (68) | 18 |')
  assert.match(amount.locator, /Line 6.*2024/)
  assert.equal(lookup(md, 'Ember Labs · Revenue FY2023', 'Markdown').value, 4101000000)
  const pdf =
    'Notes\f(in millions)\nYears ended December 31,\n2024 2023 2022\nTotal revenues $ 125,491 $ 100,210 $ 97,112\nResearch and development 2,821 1,936 1,250\nNet income 280 115\n'
  const rd = lookup(pdf, 'R&D FY2023', 'PDF')
  assert.equal(rd.value, 1936000000)
  assert.equal(rd.unit, 'USD')
  assert.match(rd.locator, /Page 2 · Line 5/)
  assert.ok(
    !parseText(pdf, 'PDF').entries.some((e) => e.metric === 'Net income' && typeof e.value === 'number'),
  )
})
test('Intake · an incompatible value in another issuer or period is not a conflict', () => {
  const material = parseText(
    'Company,Year,Sales\nBirch,2024,$5m\nBirch,2025,$4m\nLodge,2024,$2m\nBirch,2025,$4.1m',
    'CSV',
  )
  const p = makeProject('org', 'Org')
  p.docs = [asSource(material, emptyMetadata())]
  const e = evaluate(p)
  assert.equal(e.nodes.get(key('Birch · Revenue FY2024'))?.status, 'Reported')
  assert.equal(e.nodes.get(key('Birch · Revenue FY2025'))?.status, 'Conflict')
  assert.equal(e.nodes.get(key('Lodge · Revenue FY2024'))?.status, 'Reported')
})
test('Intake · English polarity conflicts link to both passages; dates, uncertainty and negation remain distinct', () => {
  const p = makeProject('lab', 'Lab')
  p.docs = [
    'Project Marigold is still active.',
    'Project Marigold has been discontinued.',
    'Project Marigold may be cancelled.',
    'Project Marigold is not active in 2025.',
  ].map((s, i) => asSource(parseText(s), { ...emptyMetadata(), title: 'Source ' + i }))
  const e = evaluate(p)
  const node = e.nodes.get(key('Project Marigold · Active'))!
  assert.equal(node.status, 'Conflict')
  assert.equal(node.refs.length, 2)
  assert.equal(e.nodes.get(key('Project Marigold · Active FY2025'))?.value, 'No')
  assert.equal(lookup('The Mosaic proposal was not approved.', 'Mosaic proposal · Approved').value, 'No')
  assert.equal(lookup('The Mosaic proposal was authorized.', 'Mosaic proposal · Approved').value, 'Yes')
  assert.equal(
    lookup('The Mosaic proposal has not been approved.', 'Mosaic proposal · Approved').value,
    'No',
  )
  for (const unsure of [
    'The program could be active.',
    'If the program is active, research will begin.',
    'The deadline was reportedly cancelled.',
    'The program is not cancelled.',
    'The program is active or cancelled.',
  ])
    assert.ok(!parseText(unsure).entries.some((e) => e.assertion === 'polarity'), unsure)
})
test('Intake · collection validates aliases and deduplicates full matching sources without hiding changes', () => {
  const row = {
    text: 'Revenue: 31\nR&D: 3',
    title: 'Annual results',
    valid: '2024-12-31',
    known: '2025-03-01',
    entity: 'Sea Pines',
    period: 'FY 2024',
    unit: 'USD millions',
  }
  const sources = parseCollection(JSON.stringify({ sources: [row, row, { ...row, entity: 'Second' }] }))
  assert.equal(sources.length, 2)
  assert.equal(sources[0].entries[0].label, 'Sea Pines · Revenue FY2024')
  assert.equal(sources[0].entries[0].value, 31000000)
  assert.equal(sources[1].entries[1].label, 'Second · R&D FY2024')
  assert.ok(sources[0].note?.includes('USD millions'))
  for (const changes of [
    { entity: 3 },
    { period: '2025 or 2026' },
    { unit: { money: true } },
    { url: 'javascript:alert(1)' },
  ])
    assert.throws(
      () => parseCollection(JSON.stringify({ sources: [row, { ...row, ...changes }] })),
      /Source 2/,
    )
})

test('Intake · changing amounts produce two period-specific observations; rates and ranges are not levels', () => {
  const text =
    'For FY2025, Nacre reported revenue that rose 45%. Its R&D spending increased from $1.10m in 2024 to $1.45m in 2025.'
  const results = parseText(text).entries.filter((e) => e.assertion === 'measure')
  assert.deepEqual(
    results.map((e) => [e.metric, e.period, e.value]),
    [
      ['R&D', 'FY2024', 1100000],
      ['R&D', 'FY2025', 1450000],
    ],
  )
  assert.equal(
    lookup('Revenue for the year ended June 30, 2025 grew 22% to $241 million.', 'Revenue FY2025').value,
    241000000,
  )
  for (const problem of [
    'Revenue was $33m-$36m.',
    'Revenue was $5.2 billion per employee in FY2024.',
    'Net income was $1.5 million per share.',
    'Net sales of $77 billion were anticipated.',
    'The company reported $4m in net income per share.',
    'Forecast revenue: $100m',
    'Net sales FY2024: 43%',
    'Projected revenue: $20m',
    'R&D was $2.3MM–$4MM.',
    'Gross profit was $4.0 million in the first quarter of 2024.',
    'Revenue excluding the transaction was $2.1b.',
    'Deferred revenue was $100m.',
    'Cost of revenue in 2025 was $4m.',
    'Revenue in 2025 was $20,00m.',
    'Revenue FY2024: €3.4m USD',
    'Revenue totals $3.1 million to $3.4 million.',
  ])
    assert.ok(
      parseText(problem).entries.every(
        (e) =>
          e.metric !== 'Revenue' &&
          e.metric !== 'Net income' &&
          e.metric !== 'R&D' &&
          e.metric !== 'Gross profit',
      ),
      problem,
    )
})
test('Intake · unfamiliar issuers in free text, jointly embedded amounts, and several organizations on one line', () => {
  const text =
    'For FY2024, Green Ventures generated $312m in revenue and spent $97m on R&D. Copper & Zinc Limited posted net sales of $180.5 million in 2024.'
  assert.equal(lookup(text, 'Green Ventures · Revenue FY2024').value, 312000000)
  assert.equal(lookup(text, 'Green Ventures · R&D FY2024').value, 97000000)
  assert.equal(lookup(text, 'Copper & Zinc · Revenue FY2024').value, 180500000)
  assert.equal(
    lookup('In 2025, Plum reported $100m revenue and $7m R&D.', 'Plum · R&D FY2025').value,
    7000000,
  )
})
test('Intake · financial statements in compact text and CSV: year labels and scales preserved; no per-share estimates', () => {
  const lines = [
    '(In millions, except per share amounts)',
    'Year Ended June 30, 2025 2024 2023',
    'Revenue:',
    'Product $ 1,300 $ 1,090 $ 950',
    'Total revenue 1,900 1,400 1,203',
    'Research and development 324 295 230',
    'Operating income 260 208 160',
    'Net income $ 216 $ 174 $ 119',
    'Earnings per share:',
    'Basic $ 0.99 $ 0.86 $ 0.54',
  ]
  const source = parseText(lines.join('\n'), 'Text', 'Income statement', { entity: 'Corner LLC' })
  const cost = source.entries.find((e) => e.label === 'Corner · R&D FY2025')
  assert.equal(cost?.value, 324000000)
  assert.equal(cost?.unit, 'USD')
  assert.equal(cost?.quote, lines[5])
  assert.match(cost!.locator, /Line 6 · FY2025 \(header 2, units 1\)/)
  assert.ok(!source.entries.some((e) => typeof e.value === 'number' && e.label.includes('Basic')))
  const annual = parseText('Metric,2025\nSales,2945\nResearch and development,45', 'CSV', 'FY25', {
    entity: 'Trident',
    unit: 'USD millions',
  })
  assert.deepEqual(
    annual.entries.map((e) => [e.label, e.value]),
    [
      ['Trident · Revenue FY2025', 2945000000],
      ['Trident · R&D FY2025', 45000000],
    ],
  )
  assert.equal(lookup('Line item,2023,2024\nRevenue,$12m,$18m', 'Revenue FY2024', 'CSV').value, 18000000)
})
test('Intake · decision polarity handling and non-interchangeable project scopes', () => {
  const p = makeProject('org', 'Portfolio')
  p.docs = [
    'The board approved Project Copper.',
    'Project Copper was rejected.',
    'Project Cobalt was not approved.',
    'Project Copper continues.',
    'Project Copper was terminated.',
    'Project Copper is active in 2025.',
  ].map((s, i) => asSource(parseText(s), { ...emptyMetadata(), title: 'Memo ' + i }))
  const e = evaluate(p)
  assert.equal(e.nodes.get(key('Project Copper · Approved'))?.status, 'Conflict')
  assert.equal(e.nodes.get(key('Project Cobalt · Approved'))?.value, 'No')
  assert.equal(e.nodes.get(key('Project Copper · Active'))?.status, 'Conflict')
  assert.equal(e.nodes.get(key('Project Copper · Active FY2025'))?.value, 'Yes')
})
test('Intake · overlapping year/quarter/issuer rows, exact references and unsupported unit conflicts', () => {
  const t =
    'Company,Period,Revenue (USD thousands),R&D (USD thousands)\nArgo,Q4 FY2024,"1,800",35.1\nArgo,2024,"4,700",150\nTwitchy,2024,"3,800",50'
  assert.equal(lookup(t, 'Argo · R&D Q4 FY2024', 'CSV').value, 35100)
  assert.equal(lookup(t, 'Argo · Revenue FY2024', 'CSV').quote, t.split('\n')[2])
  const p = makeProject('ledger', 'Distinct currencies')
  p.docs = ['Company: Argo Inc.\nNet sales in 2024 were €4.70m.', t].map((v, i) =>
    asSource(parseText(v, i ? 'CSV' : 'Text'), { ...emptyMetadata(), title: 'Note ' + i }),
  )
  assert.equal(evaluate(p).nodes.get(key('Argo · Revenue FY2024'))?.status, 'Conflict')
  assert.throws(
    () => parseText('metric,value,unit\nRevenue,318,EUR', 'CSV', 'Invalid', { unit: 'USD millions' }),
    /units/,
  )
})

test('Intake · novel names and values generated at run time agree across prose and normalized tables', () => {
  for (let i = 0; i < 24; i++) {
    const name = 'W' + randomBytes(5).toString('hex')
    const year = randomInt(2001, 2026)
    const revenue = randomInt(30, 9400)
    const rd = randomInt(0, 900)
    const line =
      'In fiscal ' +
      year +
      ', ' +
      name +
      ' reported revenue of $' +
      revenue +
      ' million and R&D expenses of $' +
      rd +
      ' million.'
    const expected =
      'Company,Year,Net sales (USD millions),R&D (USD millions)\n' +
      name +
      ',' +
      year +
      ',' +
      revenue +
      ',' +
      rd
    const a = parseText(line).entries,
      b = parseText(expected, 'CSV').entries
    assert.equal(a.length, 2, line)
    assert.deepEqual(
      a.map((e) => [e.label, e.value, e.unit]),
      b.map((e) => [e.label, e.value, e.unit]),
    )
    assert.deepEqual(
      a.map((e) => [e.label, e.value, e.unit]),
      [
        [name + ' · Revenue FY' + year, revenue * 1e6, 'USD'],
        [name + ' · R&D FY' + year, rd * 1e6, 'USD'],
      ],
    )
    assert.ok(a.every((e) => line.includes(e.quote)) && b.every((e) => expected.includes(e.quote)))
  }
})
test('Intake · same dimensioned keys for unknown engineering fields; no sales rule required', () => {
  const a = 'Entity: Archive\nThe median latency was 43 ms in 2025.\nThe median latency was 72 ms in 2024.'
  const b =
    'Entity,Period,metric,value,unit\nArchive,2025,median latency,43,ms\nArchive,2024,median latency,71,ms'
  const p = makeProject('scratch', 'Service health')
  p.docs = [a, b].map((s, i) =>
    asSource(parseText(s, i ? 'CSV' : 'Text'), { ...emptyMetadata(), title: 'Test ' + i }),
  )
  const m = evaluate(p)
  const unchanged = m.nodes.get(key('Archive · median latency FY2025'))!
  assert.equal(unchanged.refs.length, 2)
  assert.equal(unchanged.value, 43)
  assert.equal(unchanged.unit, 'ms')
  assert.equal(m.nodes.get(key('Archive · median latency FY2024'))?.status, 'Conflict')
  assert.equal(
    lookup('Name,Net sales FY2024,R&D FY2025\nOpaline,167,20', 'Opaline · Revenue FY2024', 'CSV').value,
    167,
  )
})
test('Intake · original CSV records survive escaped quotes, blank lines, and multiline cells', () => {
  const text = 'Metric,Value\nNotes,"two ""blocks""\nof text"\n\nNet sales,"$7,320"'
  const entries = parseText(text, 'CSV').entries
  assert.equal(entries.length, 2)
  assert.equal(entries[0].quote, 'Notes,"two ""blocks""\nof text"')
  assert.equal(entries[1].quote, 'Net sales,"$7,320"')
  assert.match(entries[1].locator, /Line 5$/)
  assert.equal(entries[1].value, 7320)
})
test('Intake · mixed quarter and year information must be explicit', () => {
  assert.throws(() => parseText('Company,Period,Revenue FY2023\nAster,Q4 FY2023,42', 'CSV'), /disagrees/)
  const text =
    'In Q3 FY2024, Amber Systems reported total revenue of $20.8 million and R&D spending of $421 thousand.'
  assert.equal(lookup(text, 'Amber Systems · Revenue Q3 FY2024').value, 20800000)
  assert.equal(lookup(text, 'Amber Systems · R&D Q3 FY2024').value, 421000)
  const txt = 'Three months ended June 30,\n2024 2023\nTotal revenue $ 1,050 $ 840'
  assert.ok(!parseText(txt).entries.some((e) => typeof e.value === 'number'))
})

test('Intake · monetary amounts near calendar years do not contaminate period detection', () => {
  const text =
    'In fiscal 2021, Arbor Inc. reported revenue of $2023 million and R&D expenses of $39 million.'
  assert.equal(lookup(text, 'Arbor · R&D FY2021').value, 39000000)
  assert.equal(lookup(text, 'Arbor · Revenue FY2021').value, 2023000000)
  assert.equal(lookup('Revenue was USD 2024 million.', 'Revenue').value, 2024000000)
})

test('Intake · separate quarter columns cannot silently become annual totals', () => {
  const sheet = 'Issuer,Year,Quarter,Revenue ($m)\nHoneywood,2024,Q1,520\nHoneywood,2024,2,610'
  assert.deepEqual(
    parseText(sheet, 'CSV').entries.map((e) => [e.label, e.value]),
    [
      ['Honeywood · Revenue Q1 FY2024', 520000000],
      ['Honeywood · Revenue Q2 FY2024', 610000000],
    ],
  )
  assert.throws(() => parseText('Year,Quarter,Revenue\n2024,Q5,1', 'CSV'), /quarter/)
  assert.throws(() => parseText('Year,Quarter,Revenue\n2024,Q1 FY2025,1', 'CSV'), /quarter/)
})

test('Intake · repeated headings scope segment observations, while a later pro forma table stays text', () => {
  const report = [
    'Issuer: Coldwater',
    'Table 7',
    '(In millions)',
    'Year Ended May 31, 2022 2021',
    'Total revenue $ 815 $ 710',
    'Net income 51 44',
    'Segment revenue and operating income were as follows:',
    'Table 8',
    '(In millions)',
    'Year Ended May 31, 2022 2021',
    'Retail',
    'Revenue $ 312 $ 270',
    'Operating income 32 26',
    'Industrial Products',
    'Revenue $ 503 $ 440',
    'Operating income 63 31',
    'Total',
    'Revenue $ 815 $ 710',
    'Operating income 95 57',
    'The supplemental financial results on an unaudited pro forma basis were as follows:',
    'Table 9',
    '(In millions, except per share amounts)',
    'Year Ended May 31, 2022 2021',
    'Revenue $ 823 $ 739',
    'Net income 53 46',
  ].join('\n')
  const doc = asSource(parseText(report), emptyMetadata())
  const e = evaluate({ docs: [doc], rules: [] })
  const revenue = e.nodes.get(key('Coldwater · Revenue FY2022'))!
  assert.equal(revenue.status, 'Reported')
  assert.equal(revenue.value, 815000000)
  assert.equal(revenue.refs.length, 2)
  const part = doc.entries.find((e) => e.label === 'Coldwater · Industrial Products Revenue FY2022')!
  assert.equal(part.value, 503000000)
  assert.equal(part.metric, 'Industrial Products Revenue')
  assert.equal(part.entity, 'Coldwater')
  assert.match(part.locator, /Line 15 .*scope 14: Industrial Products/)
  assert.equal(doc.entries.find((e) => e.quote === 'Revenue $ 823 $ 739')?.prose, true)
  assert.equal(e.nodes.get(key('Coldwater · Net income FY2021'))?.value, 44000000)
  assert.ok(![...e.nodes.values()].some((n) => n.status === 'Conflict'))
})

test('Intake · segment, division, transcript and company totals do not collapse into one field', () => {
  const csv =
    'Company,Year,Segment,Revenue (USD millions)\nBay City,2024,West,50\nBay City,2024,East,30\nBay City,2024,Total,80'
  const report =
    'Issuer: Bay City\n| Metric | 2024 | 2023 |\n|---|---|---|\n| West | | |\n| Revenue | $50m | $46m |\n| East | | |\n| Revenue | $30m | $29m |'
  const transcript =
    'Company: Bay City\nPeriod: FY2024\nNow to our segment results.\nRevenue was $50 million.\nNext, the East segment. Revenue was $30 million.\nNow, back to total company results.\nRevenue was $80 million.'
  const docs = [
    asSource(parseText(csv, 'CSV'), emptyMetadata()),
    asSource(parseText(report, 'Markdown'), emptyMetadata()),
    asSource(parseText(transcript), emptyMetadata()),
  ]
  const e = evaluate({ docs, rules: [] })
  for (const [metric, n] of [
    ['Revenue', 80],
    ['West Revenue', 50],
    ['East Revenue', 30],
  ] as const) {
    const node = e.nodes.get(key('Bay City · ' + metric + ' FY2024'))!
    assert.equal(node.value, n * 1e6)
    assert.equal(node.refs.length, 2)
  }
  assert.ok(
    !parseText(
      'Company: Bay City\nCloud (formerly server) revenue rose 28% to $312m.\nProduct revenue: $101m',
    ).entries.some((e) => e.metric === 'Revenue'),
  )
})

test('Intake · no segment or currency guess from a different table; same-scope disagreement stays contested', () => {
  const text =
    'Company: Fir\nTable 1\n(In millions)\nYear Ended July 31, 2024 2023\nBalance, beginning of period $ 500 $ 465\nNet income 51 47\nTable 2\n(In millions)\nYear Ended July 31, 2024 2023\nTotal revenue € 21 € 19\nTotal revenue € 24 € 19'
  const doc = asSource(parseText(text), emptyMetadata())
  const e = evaluate({ docs: [doc], rules: [] })
  assert.equal(e.nodes.get(key('Fir · Net income FY2024'))?.unit, 'USD')
  assert.match(doc.entries.find((e) => e.label === 'Fir · Net income FY2024')!.locator, /currency line 5/)
  assert.equal(e.nodes.get(key('Fir · Net income FY2024'))?.value, 51000000)
  assert.equal(e.nodes.get(key('Fir · Revenue FY2024'))?.status, 'Conflict')
  assert.equal(e.nodes.get(key('Fir · Revenue FY2023'))?.unit, 'EUR')
  assert.equal(e.nodes.get(key('Fir · Revenue FY2023'))?.value, 19000000)
})
