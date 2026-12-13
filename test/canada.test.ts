import test from 'node:test'
import assert from 'node:assert/strict'
import { parseText } from '../src/engine/ingest.ts'
import { readResearch, ask } from '../mcp/client.ts'
import { bank, conflict, expected, hurdle, missing, rank, simple } from '../research/canada-reference.ts'
import { challenge, checkChallenge } from '../research/canada.ts'
import { cleared } from '../src/engine/model.ts'

const fields = (input: string) =>
  parseText(input, 'PDF', 'Release', { entity: 'Harbour Vista' }).entries.filter(
    (r) => r.assertion === 'measure',
  )
test('Statements · split Canadian dates, local dollars, notes and a quarterly comparator', () => {
  const body = [
    'Consolidated Statement of Income3',
    '3 The quarterly figures are unaudited; twelve months ended',
    'October 31, 2029 are audited.',
    '(millions of Canadian dollars, except per share data) For the three months ended For the twelve months ended',
    'October 31',
    '2029',
    'October 31',
    '2028',
    'October 31',
    '2029',
    'October 31',
    '2028',
    'Total revenues $ 513 $ 312 $ 1,292 $ 965',
    'Net income 6 2 23 18',
    'Net income available to common shareholders 4 2 14 12',
  ].join('\n')
  const entries = fields(body)
  assert.deepEqual(
    entries.map((e) => [e.period, e.value, e.unit]),
    [
      ['Q4 FY2029', 513e6, 'CAD'],
      ['Q4 FY2028', 312e6, 'CAD'],
      ['FY2029', 1292e6, 'CAD'],
      ['FY2028', 965e6, 'CAD'],
      ['Q4 FY2029', 6e6, 'CAD'],
      ['Q4 FY2028', 2e6, 'CAD'],
      ['FY2029', 23e6, 'CAD'],
      ['FY2028', 18e6, 'CAD'],
    ],
  )
  assert.match(entries[2].quote, /^\S+ revenues \$ 513/)
  assert.match(entries[2].locator, /Line 13 · FY2029 .*units 4/)
  for (const bad of [
    body.replace('3 The', '2 The'),
    body.replace('unaudited', 'pro forma'),
    body.replace('October 31\n2028', 'January 1\n2028'),
    body.replace('Canadian', 'unknown'),
    body.replace('$ 513', 'US$ 513'),
    body.replace('For the twelve', 'For the six'),
  ])
    assert.equal(
      fields(bad).some((e) => e.period?.startsWith('FY')),
      false,
    )
})
const compact = [
  'Condensed consolidated statements of operations',
  '(In US $ millions)',
  '(2) Results include fees',
  'and net commissions.',
  '(3) Cash flow excludes taxes.',
  'Three months ended',
  'December 31,',
  'Years ended',
  'December 31,',
  '2028 2027 2028 2027',
  'Revenues',
  'Ticket sales 5 4 36 20',
  'Service fees 10 6 80 54',
  '15 10 116 74',
  'Cost of revenues',
  'Ticket sales 2 1 15 11',
  'Service fees 7 4 25 39',
  '9 5 40 50',
  'Net income 3 3 14 11',
].join('\n')
test('Statements · an unlabeled total must foot across all columns and retain the printed value', () => {
  const revenue = (text: string) => fields(text).filter((r) => r.metric === 'Revenue')
  const accepted = revenue(compact)
  assert.deepEqual(
    accepted.map((r) => r.value),
    [15e6, 10e6, 116e6, 74e6],
  )
  assert.equal(accepted[2].quote, '15 10 116 74')
  assert.match(accepted[2].locator, /subtotal rows 11–13/)
  for (const bad of [
    compact.replace('15 10 116', '16 10 116'),
    compact.replace('Service fees', 'Ticket sales'),
    compact.replace('Service fees', 'Adjusted sales'),
    compact.replace('Service fees', 'Service fees EUR'),
    compact.replace('Ticket sales 5', 'Ticket sales US$5'),
    compact.replace('Three months ended', 'Pro forma results\nThree months ended'),
    compact.replace('December 31,', 'November 30,'),
  ])
    assert.equal(revenue(bad).length, 0)
})
test('Statements · do not promote segment rows, EPS or an adjusted measure', () => {
  const raw = [
    'Consolidated Statements of Income',
    '(thousands of United States dollars, except per share amounts)',
    'Year Ended',
    'December 31,',
    '2028 2027',
    'REVENUES',
    'Revenues from freight operations (Note 27) $1,280 $ 800',
    'COSTS AND EXPENSES',
    'Net income for the year $ 120 $ 40',
    'Net income per share (Note 3) $ 0.87 $ 0.30',
  ].join('\n')
  assert.deepEqual(
    fields(raw).map((r) => r.value),
    [1280000, 800000, 120000, 40000],
  )
  assert.equal(
    fields(raw.replace('COSTS AND EXPENSES', 'Revenues from freight operations $200 $30')).some(
      (e) => e.metric === 'Revenue',
    ),
    false,
  )
  assert.equal(
    fields(raw.replace('freight', 'discontinued')).some((e) => e.metric === 'Revenue'),
    false,
  )
  assert.equal(
    fields(raw.replace('Net income for', 'Adjusted net income for')).some((e) => e.metric === 'Net income'),
    false,
  )
  assert.equal(fields(raw.replace('United States', 'unrecognized')).length, 0)
})
test('Statements · a note section cannot borrow the previous date or USD scale', () => {
  const body =
    '(thousands of United States dollars, except where noted)\n2028 2027\nTotal assets $ 760 $ 659\nNote:\nTotal assets $ 125 $ 81'
  assert.deepEqual(
    fields(body).map((r) => r.value),
    [760000, 659000],
  )
  const risk =
    'All amounts are expressed in Canadian dollars.\nRetail reported net income was $719 million (US$520 million).\nAccordingly, the combined total assets of the U.S. Bank were US$8 billion.'
  assert.equal(fields(risk).length, 0)
  const explicit = fields(risk + '\nU.S. Bank assets were US$8 billion.')
  assert.deepEqual(
    explicit.map((e) => [e.metric, e.value, e.unit]),
    [['U.S. Bank assets', 8e9, 'USD']],
  )
})
test('Long PDF · exact page and line ranges, no cross-page joins or truncated facts', () => {
  const pages = Array.from({ length: 200 }, () =>
    Array.from({ length: 35 }, (_, i) => 'Evidence row ' + i).join('\n'),
  )
  pages[170] = 'First line\nSecond line\nLimit: 57 kg\nFourth line\nFifth line'
  const entries = parseText(pages.join('\f'), 'PDF').entries
  const page = entries.filter((e) => e.locator.startsWith('Page 171 · '))
  assert.deepEqual(
    page.map((e) => e.value),
    ['First line\nSecond line', 57, 'Fourth line\nFifth line'],
  )
  assert.match(page[0].locator, /Line 1–2$/)
  assert.match(page[1].locator, /Line 3$/)
  assert.match(page[2].locator, /Line 4–5$/)
  for (const entry of entries) assert.ok(entry.quote.length <= 560)
  assert.throws(() => parseText([...pages, 'end'].join('\f'), 'PDF'), /exceeds 200 pages/)
  assert.throws(
    () => parseText(['Capacity: 8 kg\n'.repeat(6001), ...pages.slice(1)].join('\f'), 'PDF'),
    /6,000 entries/,
  )
})
test('Canada · 12 cells via local MCP, both thresholds, unsupported currency rank & future refusal', async () => {
  const packet = await readResearch('research/canada.atlas.json')
  const p = packet.project
  assert.equal(p.docs.length, 3)
  assert.equal(ask(p, bank).status, 'Derived')
  for (const q of [hurdle, simple]) {
    const result = ask(p, q)
    assert.equal(result.status, 'Derived')
    assert.ok(
      result.answer.endsWith(
        q === hurdle
          ? '1 of 3 comparable series: TD Bank Group.'
          : '2 of 3 comparable series: Agnico Eagle, TD Bank Group.',
      ),
    )
    assert.equal(result.citations.length, 12)
    for (const company of expected) {
      const refs = result.citations.filter(
        (c) => c.url === company.url + '#page=' + company.page && c.unit === company.currency,
      )
      assert.deepEqual(refs.map((r) => r.value).sort(), [...company.net, ...company.revenue].sort())
    }
  }
  assert.equal(ask(p, missing).status, 'Unknown')
  assert.equal(ask(p, rank).status, 'Unknown')
  const historical = ask(p, conflict, { ...cleared(), known: '2026-02-28' })
  assert.equal(historical.status, 'Unknown')
  assert.ok(historical.citations.every((c) => c.known <= '2026-02-28'))
})

test('Statements · reconcile after-tax earnings before share allocation and keep corporate actions separate', () => {
  const statement = [
    'Consolidated statements of earnings',
    'Year ended May 31, 2028 2027 2026',
    '(millions of Canadian dollars, except per share amounts)',
    'Total operating revenues (Note 2) 180 150 144',
    'Earnings before income taxes 46 32 50',
    'Income tax expense (Note 11) (6) (4) (8)',
    'Earnings 40 28 42',
    'Earnings attributable to controlling interests 39 27 40',
    'Earnings attributable to common shareholders 36 24 32',
  ].join('\n')
  const wrapped = [
    'Supplemental pro forma financial information of the combined business',
    'assuming the transaction had closed at the start of the period, is as follows:',
    'Year ended May 31, 2028 2027',
    '(unaudited; millions of Canadian dollars)',
    'Operating revenues 994 367',
  ].join('\n')
  const actual = fields([statement, wrapped, wrapped.replace('pro forma', 'unconsolidated')].join('\f'))
  assert.deepEqual(
    actual.filter((e) => e.metric === 'Net income').map((e) => [e.value, e.unit]),
    [
      [40e6, 'CAD'],
      [28e6, 'CAD'],
      [42e6, 'CAD'],
    ],
  )
  assert.deepEqual(
    actual.filter((e) => e.metric === 'Revenue').map((e) => e.value),
    [180e6, 150e6, 144e6],
  )
  for (const broken of [
    statement.replace('40 28', '40 29'),
    statement.replace('(6)', '(16)'),
    statement.replace('Income tax expense', 'Asset gain'),
    statement.replace('Earnings 40', 'Adjusted earnings 40'),
  ])
    assert.ok(!fields(broken).some((e) => e.metric === 'Net income'))
})
test('Narrative · no financial field from a delta or a wrapped preposition', () => {
  const prose =
    'In June 2027, the commission ordered a decrease to annual revenue of US$13.4 million.\nto: the volatility of our operations.'
  assert.equal(fields(prose).length, 0)
  assert.ok(parseText(prose, 'PDF').entries.every((row) => row.prose))
})

test('Statements · weekly year-end shifts require the same quarter/year date pairs', () => {
  const body = [
    'Condensed consolidated statements of earnings and comprehensive income',
    '(in thousands of U.S. dollars, except per share data) - unaudited',
    'Three months ended Twelve months ended',
    'December 27,',
    '2026 December 28,',
    '2025 December 27,',
    '2026 December 28,',
    '2025',
    'Net sales $ 200 $ 478 $ 700 $ 1,380',
    'Net earnings from continuing operations 20 4 78 65',
    'Net earnings 21 4 79 65',
    'Comprehensive income 42 7 82 74',
  ].join('\n')
  assert.deepEqual(
    fields(body).map((r) => r.value),
    [200000, 478000, 700000, 1380000, 21000, 4000, 79000, 65000],
  )
  assert.deepEqual(
    fields(body)
      .slice(0, 4)
      .map((r) => r.period),
    ['Q4 FY2026', 'Q4 FY2025', 'FY2026', 'FY2025'],
  )
  for (const broken of [
    body.replace('December 27,', 'December 25,'),
    body.replaceAll('December 27,', 'December 25,'),
    body.replaceAll('December', 'February'),
    body.replaceAll('U.S.', 'unsupported'),
    body.replaceAll('U.S.', 'New Zealand'),
  ])
    assert.equal(fields(broken).length, 0)
})
test('Narrative · a hard line wrap does not remove an exclusion qualifier', () => {
  const raw = [
    'Sales increased last year. Excluding the acquisition since November 3,',
    '2028 to November 30, 2028, net sales were $130 million.',
    'Net sales were $179 million in 2028.',
  ].join('\n')
  assert.deepEqual(
    fields(raw).map((e) => [e.period, e.value]),
    [['FY2028', 179e6]],
  )
})
test('Canada · temporal inclusion, deliberate contradiction and withdrawal through stdio', async () => {
  const { collection } = await readResearch('research/canada.atlas.json')
  checkChallenge(await challenge(JSON.parse(collection).sources))
})
