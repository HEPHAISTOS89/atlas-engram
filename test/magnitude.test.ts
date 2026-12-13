import test from 'node:test'
import assert from 'node:assert/strict'
import { parseText } from '../src/engine/ingest.ts'
const cover = 'Fiscal years ended December 31 2025 2024\nRevenue $ 712 $ 422'
const body =
  'CONSOLIDATED STATEMENTS OF INCOME\nFor the fiscal years ended December 31\n(in millions of U.S. dollars, except per share amounts)\nNotes 2025 2024\nRevenues 3,11 $ 712 $ 422\nNet income $ 277 $ 167'
function revenue(s: string) {
  return parseText(s, 'PDF', 'Independent annual report', { entity: 'West River' }).entries.filter(
    (x) => x.metric === 'Revenue',
  )
}
test('Dollar scales · never lift a bare summary onto an unrelated scale', () => {
  assert.equal(revenue(cover + '\fIn millions of U.S. dollars').length, 0)
  const rows = revenue(cover + '\f' + body)
  assert.deepEqual(rows.map((x) => x.value).sort(), [422000000, 712000000])
  for (const row of rows) {
    assert.equal(row.unit, 'USD')
    assert.match(row.locator, /Page 2 · Line 5/)
    assert.match(row.quote, /Revenues 3,11/)
  }
})
test('Dollar scales · a spurious number is not a footnote without an explicit column and currency', () => {
  for (const text of [
    body.replace('Notes ', ' '),
    body.replace('3,11', '7,100'),
    body.replace('$ 712 $ 422', '712 422'),
    body.replace('712 $ 422', '712 $ 422 $ 54'),
  ])
    assert.equal(revenue(text).length, 0)
})
test('PDF table · bind trailing denomination to aligned annual rows, not a statement on another page', () => {
  const t = [
    'Years ended December 31 2025 2024',
    '$ $',
    'Revenues (note 3) 761.4 619.5',
    'Net earnings 81.9 40.3',
    'Accompanying notes',
    'Consolidated statements of earnings',
    '(in millions of Canadian dollars, except per share amounts)',
  ].join('\n')
  assert.deepEqual(
    revenue(t).map((x) => [x.value, x.unit, x.locator]),
    [
      [761400000, 'CAD', 'Page 1 · Line 3 · FY2025 (header 1, units 7)'],
      [619500000, 'CAD', 'Page 1 · Line 3 · FY2024 (header 1, units 7)'],
    ],
  )
  assert.equal(revenue(t.replace('Canadian', 'U.S.'))[0].unit, 'USD')
  for (const s of [
    t.replace('Canadian', 'Australian'),
    t.replace('$ $', '$ €'),
    t.replace('761.4', '761.4 123'),
    'Pro forma income\n' + t,
    t.replace('Consolidated', '\fConsolidated'),
    t.replace('Consolidated', 'Years ended 2022 2021\nConsolidated'),
  ]) {
    assert.equal(revenue(s).length, 0, s)
  }
})
test('Affiliate earnings are not a second consolidated net income, but remain searchable', () => {
  const entity = 'Green & Co'
  for (const group of ['affiliates', 'joint ventures', 'our subsidiaries']) {
    const text =
      'Income (loss) from ' +
      group +
      ' increased 34%, to net income of $60 million for the year ended December 31, 2025.'
    const rows = parseText(text, 'PDF', 'Statement', { entity }).entries
    assert.equal(rows.length, 1)
    assert.equal(rows[0].quote, text)
    assert.ok(rows[0].prose)
  }
})
