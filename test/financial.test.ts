import { flattenHtml } from '../src/engine/html.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseText } from '../src/engine/ingest.ts'
import { key, type Source } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'

const source = (text: string, id = 'd:1'): Source => ({
  ...parseText(text, 'PDF', id, { entity: 'Riverbend' }),
  id,
  origin: 'Synthetic',
  owners: [],
  known: '2026-03-01',
  valid: '2025-12-31',
  title: id,
})
const annual =
  'CONSOLIDATED STATEMENTS OF EARNINGS\n(in millions, except per share data)\nFiscal Year Ended   Dec 31,\n2025   Dec 31,\n2024   Dec 31,\n2023\nNet revenues:\nProduct   $   2,019   $   1,650   $   1,335\nTotal net revenues   2,046.4   1,672.2   1,430.7\nNet earnings attributable to Riverbend   $   344   $   295   $   258'
const read = (...docs: Source[]) =>
  evaluate({ docs, rules: [] }).nodes.get(key('Riverbend · Revenue FY2025'))
test('Financial · PDF split headers, table precision vs decimal narrative; preserve weaker evidence separately', () => {
  const d = source('Net revenues increased to $2.0 billion in fiscal 2025.\f' + annual)
  const n = read(d)!
  assert.equal(n.value, 2046400000)
  assert.equal(n.refs.length, 1)
  assert.equal(n.rounded?.length, 1)
  assert.match(d.entries[n.refs[0].index].locator, /Page 2 · Line 9.*header 1–6, units 2/)
  assert.equal(d.entries[n.rounded![0].index].value, 2000000000)
  assert.equal(
    read(source('Net revenues increased to $2.1 billion in fiscal 2025.\f' + annual))?.status,
    'Conflict',
  )
  assert.equal(
    read(source('Net revenues were $2.0 billion in fiscal 2025.'), source(annual, 'd:2'))?.status,
    'Conflict',
  )
  assert.equal(
    read(source('Net revenues were $2.0 billion in fiscal 2025.\f' + annual.replace('2,046.4', '2,050.0')))
      ?.status,
    'Conflict',
  )
  assert.equal(read(source('Pro forma results\n' + annual)), undefined)
})
test('Financial · statement of operations with both three- and nine-month columns', () => {
  const row =
    'CONDENSED CONSOLIDATED STATEMENTS OF INCOME\n(In millions)\n(Unaudited)\nThree Months Ended  Nine Months Ended\nSep 30,\n2025  Sep 30,\n2024 Sep 30,\n2025  Sep 30,\n2024\nTotal revenue  $ 6,181  $ 5,500  $ 16,503  $ 15,094\nOperating income  900  550  2,553  2,201'
  const data = source(row).entries.filter((r) => r.assertion === 'measure')
  assert.deepEqual(
    data.map((e) => e.period),
    ['Q3 FY2025', 'Q3 FY2024', 'Q3 FY2025', 'Q3 FY2024'],
  )
  assert.deepEqual(
    data.map((e) => e.value),
    [6181000000, 5500000000, 900000000, 550000000],
  )
  const full = row.replace('Nine', 'Twelve')
  assert.deepEqual(
    source(full)
      .entries.filter((r) => r.assertion === 'measure')
      .map((r) => r.period),
    ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024', 'Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
  )
  assert.equal(
    source(full.replace('Sep 30', 'Jun 30')).entries.filter((r) => r.assertion === 'measure').length,
    0,
  )
  assert.equal(
    source(row.replace('2024 Sep', '2023 Sep')).entries.filter((r) => r.assertion === 'measure').length,
    0,
  )
})

test('Financial · page footers apply only to that page, units after years also govern, contradictory scales block', () => {
  const body = 'Consolidated statements of earnings\n2025 2024\nNet sales $ 41 $ 20\nNet income 14 7\n'
  const d = source(
    body +
      'Dollar amounts in millions except per share amounts or as otherwise specified. 99\f2023 2022\nNet sales $ 760 $ 500',
  )
  assert.equal(read(d)?.value, 41000000)
  assert.match(d.entries.find((x) => x.value === 41000000)!.locator, /units 5/)
  assert.equal(d.entries.find((x) => x.metric === 'Revenue' && x.period === 'FY2023')?.value, 760)
  const below = body.replace('Net sales', '(in thousands, except per share data)\nNet sales')
  assert.equal(read(source(below))?.value, 41000)
  assert.equal(read(source(below + 'Dollar amounts in millions.')), undefined)
  assert.equal(read(source(body + 'The company reports gains of millions of dollars.'))?.value, 41)
})
test('Financial · full-year vs quarter and non-operating vs operating income cannot be swapped', () => {
  const d = source(
    'Consolidated Statements of Operations (unaudited)\nThree Months Ended\nJuly 31, Twelve Months Ended\nJuly 31,\n2025 2024 2025 2024\n(in millions, except per share amounts)\nNet revenue $ 9 $ 8 $ 30 $ 27\nOperating income 4 3 17 14\nTotal non-operating income 2 3 4 5\nGAAP non-operating income was $234 million in fiscal 2025.',
  )
  assert.equal(read(d)?.value, 30000000)
  assert.deepEqual(
    d.entries.filter((x) => x.metric === 'Operating income').map((x) => x.value),
    [4e6, 3e6, 17e6, 14e6],
  )
  assert.deepEqual(
    d.entries.filter((x) => x.metric === 'Revenue').map((x) => x.period),
    ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
  )
})

test('Financial · 52-week retail year, Q4 and annual comparisons with change columns', () => {
  const body =
    'Company reports fourth quarter and fiscal 2025 results.\nThe fourth quarter of fiscal 2025 was shorter than the fourth quarter of fiscal 2024.\nCONDENSED CONSOLIDATED STATEMENTS OF EARNINGS(Unaudited)\nThree Months Ended (1) Fiscal Year Ended (2)\nin millions, except per share data January 31, 2026 February 1, 2025 % Change January 31, 2026 February 1, 2025 % Change\nNet sales $ 42 $ 40 5.0 % $ 164 $ 160 2.5 %\nOperating income 10 12 (16.7) 32 33 (3.0)'
  const d = source(body)
  assert.deepEqual(
    d.entries.filter((r) => r.metric === 'Revenue').map((r) => [r.period, r.value]),
    [
      ['Q4 FY2025', 42e6],
      ['Q4 FY2024', 40e6],
      ['FY2025', 164e6],
      ['FY2024', 160e6],
    ],
  )
  assert.match(d.entries.find((r) => r.value === 10e6)!.locator, /fiscal basis 1/)
  assert.equal(d.entries.find((r) => r.value === 32e6)?.unit, 'USD')
  for (const revised of [
    body.replace('reports', 'projects'),
    body.replace('January 31', 'January 30'),
    body.replace('2024', '2022'),
    body.replace('% Change', 'sequential'),
  ])
    assert.equal(read(source(revised)), undefined)
})
test('Financial · a form may wrap the report, never include inputs; mixed iXBRL units must not leak', () => {
  const html =
    '<form><input value="hidden"><table><tr><th>2025</th><th>2024</th></tr><tr><td>Net sales</td><td><ix:nonFraction unitref="usd" scale="6">23</ix:nonFraction></td><td><ix:nonFraction unitref="USD" scale="6">20</ix:nonFraction></td></tr></table></form>'
  const txt = flattenHtml(html)
  assert.doesNotMatch(txt, /hidden/)
  assert.match(txt, /iXBRL USD millions/)
  assert.equal(read(source(txt))?.value, 23e6)
  assert.doesNotMatch(flattenHtml(html.replace('scale="6"', 'scale="3"')), /iXBRL/)
  assert.doesNotMatch(flattenHtml(html.replace('scale="6"', '')), /iXBRL/)
})

test('Financial · a diluted EPS aside does not detach the second fiscal date or become income', () => {
  const text =
    'Net earnings for fiscal 2025 were $7.6 billion, or $3.23 per diluted share, compared with net earnings of $8.1 billion, or $3.59 per diluted share in fiscal 2024.'
  const entries = (s: string) => source(s).entries.filter((e) => e.metric === 'Net income')
  assert.deepEqual(
    entries(text).map((e) => [e.value, e.period]),
    [
      [7.6e9, 'FY2025'],
      [8.1e9, 'FY2024'],
    ],
  )
  assert.ok(entries(text).every((e) => e.quote === text))
  assert.ok(
    !entries(text.replace(' in fiscal 2024', '')).some((x) => x.value === 8.1e9 && x.period === 'FY2025'),
  )
})

test('Financial · an investee schedule and shareholder amounts are not consolidated issuer results', () => {
  const table =
    'Table 1 · iXBRL USD millions\nYear Ended December 31, 2025 2024\nNet operating revenues $ 120 $ 92\nConsolidated net income 27 21\nNet income attributable to shareholders 26 18'
  const d = source(
    table +
      '\nSummary of results of equity method investees (in millions):\n' +
      table.replace('120', '100').replace('27', '24'),
  )
  assert.equal(read(d)?.value, 120e6)
  assert.deepEqual(
    d.entries.filter((e) => e.metric === 'Net income').map((e) => e.value),
    [27e6, 21e6],
  )
})

test('Financial · channel notes and expense allocations are not enterprise totals', () => {
  const body =
    'Share-based compensation expense is as follows (in millions):\nYear Ended March 31,\n2023 2024 2025\nCost of sales $ 101 $ 104 $ 116\n'
  const d = source(
    body +
      '•Riverbend Direct revenues were $1.4 billion in fiscal 2025.\nWholesale revenue was $390 million in fiscal 2025.\nOnline sales were $105 million in fiscal 2025.',
  )
  assert.equal(d.entries.filter((x) => x.assertion === 'measure').length, 0)
  assert.match(d.text, /390 million/)
})

test('Financial · a five-date caption anchors Q3 to both fiscal year ends, not to the third calendar quarter', () => {
  const labels =
    'Consolidated Statements of Operations\n(in thousands, except per share data)\nThree Months Ended Twelve Months Ended\nJune 30,\n2027 March 31,\n2027 June 30,\n2026 June 30,\n2027 June 30,\n2026\nRevenues $ 9,123 $ 8,902 $ 6,777 $ 31,000 $ 28,001\nOperating income 12 10 7 39 32'
  const values = (txt: string) => source(txt).entries.filter((e) => e.metric === 'Revenue')
  assert.deepEqual(
    values(labels).map((e) => [e.period, e.unit, e.value]),
    [
      ['Q4 FY2027', 'USD', 9123000],
      ['Q3 FY2027', 'USD', 8902000],
      ['Q4 FY2026', 'USD', 6777000],
      ['FY2027', 'USD', 31000000],
      ['FY2026', 'USD', 28001000],
    ],
  )
  assert.equal(values(labels.replace('March 31', 'March 30')).length, 0)
  assert.equal(values(labels.replace('2027 June 30', '2026 June 30')).length, 0)
  assert.equal(values(labels.replace('Twelve Months', 'Nine Months')).length, 0)
  assert.equal(values(labels.replace('Three Months', 'Six Months')).length, 0)
})
test('Financial · two change columns, consolidated before attribution, dates and units in separate captions', () => {
  const release =
    'Consolidated Statements of Income\nDollars in millions except per share amounts\nUnaudited Fourth Quarter Percent Year Ended Percent\n2025 2024 Change 2025 2024 Change\nTotal Operating Revenues 43 40 7.5 % 153 131 16.8 %\nNet Income 8 11 (27.3) % 30 28 7.1 %\nNet Income Attributable to Riverbend $ 7 $ 9 (22.2) % $ 27 $ 26 3.8 %'
  const d = source(release)
  assert.equal(read(d)?.value, 153e6)
  assert.deepEqual(
    d.entries.filter((e) => e.metric === 'Net income').map((e) => e.value),
    [8e6, 11e6, 30e6, 28e6],
  )
  assert.equal(read(source(release.replace('7.5 %', '7.5'))), undefined)
  assert.equal(read(source(release.replace('Fourth', 'Third'))), undefined)
  assert.equal(read(source(release.replace('Change 2025', '2025 Change'))), undefined)
  assert.equal(read(source(release.replace('2024 Change', '2022 Change'))), undefined)
})
test('Financial · unaudited subheading must not strip a million-fold scale or allow a foreign quarterly basis', () => {
  for (const label of ['Unaudited Dec. 31, Dec. 31,', 'Unaudited Year Ended', '(unaudited)\nYear Ended']) {
    const statement = 'Dollars in millions\n' + label + '\n2025 2024\nNet Income $ 4,153 $ 2,601'
    const n = source(statement).entries.find((e) => e.metric === 'Net income')
    assert.equal(n?.value, 4153000000)
    assert.match(n!.locator, /units 1/)
    assert.equal(
      source(statement.replace(label, 'Unaudited Three Months Ended')).entries.some(
        (e) => e.metric === 'Net income',
      ),
      false,
    )
  }
})

test('Financial · a shared month/day above the years cannot hide scale or an interim duration', () => {
  const record = (heading: string) =>
    source(
      'Consolidated Statements of Cash Flows\n(In millions)\n(Unaudited)\n' +
        heading +
        '\n2025 2024\nOperating activities:\nNet income $ 3,500 $ 1,225',
    ).entries.filter((e) => e.metric === 'Net income')
  for (const date of ['December 31,', 'Feb. 28', 'Jun 30,']) {
    const annual = record('Year ended\n' + date)
    assert.deepEqual(
      annual.map((e) => e.value),
      [3500000000, 1225000000],
    )
    assert.match(annual[0].locator, /units 2/)
    const fullYear = record('Twelve Months Ended\n' + date)
    assert.deepEqual(
      fullYear.map((e) => e.value),
      [3500000000, 1225000000],
    )
    for (const basis of [
      'Three months ended',
      'Nine months ended',
      'Pro forma results',
      '(In thousands)',
    ]) {
      assert.equal(record(basis + '\n' + date).length, 0)
    }
  }
})
