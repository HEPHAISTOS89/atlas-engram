// Test provider disagreement, not independence of the underlying revenue.
// An aggregator may consume the same filing; agreement is no audit opinion.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { cleared, makeProject, key } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { investigate } from '../src/engine/investigate.ts'
import { evaluate } from '../src/engine/evidence.ts'

type Row = {
  entity: string
  known: string
  valid: string
  text: string
  title: string
  unit: string
  format: string
  url: string
}
const sources: Row[] = JSON.parse(readFileSync('research/issuers.atlas.json', 'utf8')).sources
const primary = sources.filter(
  (d) => d.entity === 'Apple' && d.format === 'CSV' && d.valid.startsWith('2025'),
)
assert.equal(primary.length, 1)
const publication = 'https://stockanalysis.com/stocks/aapl/financials/income-statement/'
const secondary: Row = {
  title: 'Apple · FY2025 income statement · S&P Global via Stock Analysis',
  entity: 'Apple',
  known: '2026-12-12',
  valid: '2025-09-27',
  url: publication,
  format: 'CSV',
  unit: 'USD millions',
  text: 'Metric,2025\nRevenue,416161\nResearch and development,34550',
}
const bundle = JSON.stringify({ sources: [...primary, secondary] }, null, 2)
if (process.argv.includes('--save')) writeFileSync('work/cross-source.atlas.json', bundle, { flag: 'wx' })
const project = { ...makeProject('accounts', 'Compare publishers'), docs: parseCollection(bundle) }
const base = { ...cleared(), valid: '2026-12-12', known: '2026-12-12' }
const lookup = (scope = base) => {
  const e = evaluate(project, scope)
  const answer = investigate(project, scope, 'What was Apple R&D as a share of revenue in 2025?')
  return {
    answer: answer.answer,
    status: answer.status,
    citations: answer.cited.length,
    sources: new Set(answer.cited.map((c) => c.doc)).size,
    inputs: ['R&D', 'Revenue'].map((m) => e.nodes.get(key('Apple · ' + m + ' FY2025'))?.value),
  }
}
const combined = lookup(),
  before = lookup({ ...base, known: '2026-11-01' })
const withdrawals = project.docs.map((d) => lookup({ ...base, excluded: [d.id] }))
const missing = lookup({ ...base, excluded: project.docs.map((d) => d.id) })
assert.equal(combined.sources, 2)
assert.equal(combined.citations, 4)
assert.equal(combined.status, 'Derived')
assert.ok(combined.answer.endsWith(((34550 / 416161) * 100).toFixed(4) + '%.'))
for (const r of [before, ...withdrawals]) {
  assert.equal(r.answer, combined.answer)
  assert.equal(r.sources, 1)
  assert.equal(r.citations, 2)
}
assert.equal(missing.status, 'Unknown')
const disputed = lookup({
  ...base,
  intervention: { action: 'dispute', value: 400_000_000_000, field: key('Apple · Revenue FY2025') },
})
assert.equal(disputed.status, 'Conflict')
console.log(
  JSON.stringify(
    {
      method:
        'Two publishers; likely shared origin. Secondary known date is the observation date. Dispute is synthetic.',
      urls: [primary[0].url, publication],
      combined,
      before,
      withdrawals,
      missing,
      disputed,
    },
    null,
    2,
  ),
)
