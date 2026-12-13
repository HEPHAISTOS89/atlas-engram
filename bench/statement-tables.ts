// A table reading task, not a score on the FinQA QA task. Use table_ori,
// not the normalized cells or the answer program. No row annotations or
// numeric units are supplied to parseCollection. Score every eligible page.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { parseCollection } from '../src/engine/collection.ts'
import { makeProject } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { readOriginals } from '../src/engine/analysis/original.ts'
type Page = { filename: string; table: string[][]; table_ori: string[][] }
const bytes = readFileSync('work/fin-dev.json')
const sha256 = createHash('sha256').update(bytes).digest('hex')
assert.equal(sha256, 'a847fb7e0d61a3125a1e2909852df6b89f1ee64d2c5ff1bf689e332214deee51')
const pages = new Map((JSON.parse(bytes.toString()) as Page[]).map((x) => [x.filename, x]))
const eligible = [...pages.values()].filter(
  ({ table: [h] }) =>
    h.length >= 3 &&
    new Set(h).size === h.length &&
    h.slice(1).every((y) => /^(19|20)\d\d$/.test(y)) &&
    /\bin (?:thousands?|millions?|billions?)\b/i.test(h[0]),
)
// Visible formatting only. A missing marker, ratio or composite expression
// cannot serve as an absolute monetary quantity.
function visible(s: string) {
  return s
    .replace(/<\/?(?:i|b|sup|em|strong)>/gi, '')
    .replace(/&amp;/g, '&')
    .trim()
}
const quote = (s: string) => '"' + s.replaceAll('"', '""') + '"'
function oracle(cell: string, power: number) {
  const s = cell.replace(/\s/g, '').replace(/^\$/, '')
  if (!/^(?:-?\d[\d,]*(?:\.\d+)?|\(\d[\d,]*(?:\.\d+)?\))$/.test(s)) return
  return Number(s.replaceAll(',', '').replace('(', '-').replace(')', '') + 'e' + power)
}
let scored = 0,
  wrong = 0,
  correct = 0,
  missing = 0,
  audited = 0,
  negative = 0,
  other = 0,
  read = 0,
  unsafe = 0
const failures: object[] = []
for (const { filename, table_ori, table } of eligible) {
  const grid = table_ori.map((row) => row.map(visible))
  const text = grid.map((row) => row.map(quote).join(',')).join('\n')
  const power = /thousand/.test(table[0][0]) ? 3 : /billion/.test(table[0][0]) ? 9 : 6
  const p = makeProject('test', filename)
  try {
    p.docs = parseCollection(
      JSON.stringify({
        sources: [{ title: filename, known: '2025-01-01', valid: '2025-01-01', format: 'CSV', text }],
      }),
    )
    read++
  } catch (e) {
    failures.push({ filename, ingestion: String(e) })
  }
  const e = evaluate(p),
    d = p.docs[0]
  for (let row = 1; row < grid.length; row++)
    for (let col = 1; col < grid[row].length; col++) {
      const cell = grid[row][col],
        year = grid[0][col]
      const pos = 'Record ' + (row + 1) + ' · ' + year + ' · Line ' + (row + 1)
      const index = d?.entries.findIndex((x) => x.locator === pos)
      const x = d?.entries[index]
      const expected = /\b(?:ratios?|per (?:common )?share|percent|margin)\b/i.test(grid[row][0])
        ? undefined
        : oracle(cell, power)
      if (expected === undefined) {
        other++
        if (typeof x?.value === 'number' && x.unit !== '%' && Math.abs(x.value) >= 10 ** power) {
          unsafe++
          failures.push({ filename, row, col, problem: 'scaled non-level' })
        }
        continue
      }
      scored++
      if (expected < 0) negative++
      const checked = x && readOriginals(e, [{ doc: d.id, index }])
      if (x?.value === expected && x.period === 'FY' + year && x.quote === grid[row].map(quote).join(',')) {
        correct++
        if (checked?.ok && checked.cells === 1) audited++
        else failures.push({ filename, row, col, problem: 'audit' })
      } else {
        if (typeof x?.value === 'number') wrong++
        else missing++
        failures.push({ filename, row, col, problem: x?.period !== 'FY' + year ? 'period' : 'amount' })
      }
    }
}
console.log(
  JSON.stringify(
    {
      scope:
        'FinQA dev, distinct filename. Only >=2 unique plain-year columns and explicit scale in the first header. Values from original formatted tables. Tests magnitude, sign, period, exact row and independent reread; not currency inference, PDF layout or general QA.',
      sha256,
      pages: pages.size,
      eligible: eligible.length,
      read,
      scored,
      negative,
      correct,
      audited,
      wrong,
      missing,
      other,
      unsafe,
      failures,
    },
    null,
    2,
  ),
)
