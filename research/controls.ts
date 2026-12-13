// Engineering regression, not a competition score. Uses the seven independent
// publications, no private questions, no network and no target issuer lookup in the reader.
// Optional argument: the frozen earlier packet, including dynamic sidebars.
// Reprocess the same source bytes with prize-packet.ts --with-register first.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readResearch, ask } from '../mcp/client.ts'
import { investigate } from '../src/engine/investigate.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { independent } from '../src/engine/analysis/audit.ts'
import { cleared, type Project } from '../src/engine/model.ts'
import { fingerprint } from './transfer.ts'
import { hurdle } from './canada-reference.ts'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const clean = await readResearch('work/prize/registered.json')
const original = process.argv[2] ? await readResearch(process.argv[2]) : undefined
const cut = '2026-09-18'
const scope = { ...cleared(), known: cut, valid: cut }
const probes = [
  [1, '2025-10-21', 'Teck Releases North America Truth and Reconciliation Action Plan'],
  [1, '2025-10-21', 'Teck Announces Dividend'],
  [1, '2025-10-21', 'Teck Operations December 12, 2026'],
  [2, '2026-02-11', 'Shopify to Announce Third-Quarter 2026 Financial Results'],
] as const
function browse(p: Project) {
  return probes.map(([i, date, query]) => {
    const run = ask(p, query, { ...scope, valid: date, known: date })
    const id = sha(query)
    const matches = run.citations.filter((c) => c.title === p.docs[i].title && sha(c.quote) === id)
    return { date, doc: i + 1, id, status: run.status, hits: matches.map((c) => c.locator) }
  })
}
const before = original ? browse(original.project) : undefined
const after = browse(clean.project)
if (original) {
  assert.equal(original.revision, '797f5efa64530593b4f3dbb06a61134953edb2a0ef4ae5559f515d4ee4c490b5')
  assert.deepEqual(
    before?.map((x) => x.hits.length),
    [1, 1, 1, 2],
  )
  for (const [i, s] of original.project.docs.entries()) {
    const d = clean.project.docs[i]
    assert.equal(d.url, s.url)
    if (i !== 1 && i !== 2) assert.deepEqual(d, s)
    else assert.ok(d.text.length < s.text.length)
  }
}
assert.ok(after.every((x) => !x.hits.length))
assert.match(clean.project.docs[1].text, /constrained by the pace of development/i)
assert.match(clean.project.docs[2].text, /first quarter of 2026, we expect/i)
const p = clean.project
const calculate = () => investigate(p, scope, hurdle)
const baseline = calculate()
assert.equal(baseline.status, 'Derived')
const validation = independent(evaluate(p, scope), baseline)
assert.ok(validation.ok)
assert.equal(validation.originals.cells, 12)
const tests = []
for (const r of baseline.cited) {
  const d = p.docs.find((x) => x.id === r.doc)!
  const x = d.entries[r.index]
  const real = x.value
  assert.equal(typeof real, 'number')
  const checks = []
  // Simulate an ingestion defect before any calculation. All downstream
  // nodes will agree with the incorrect typed value; the text is unchanged.
  for (const substitute of [Number(real) * 1000, -Number(real)]) {
    try {
      x.value = substitute
      const output = calculate()
      assert.equal(output.status, 'Unknown')
      assert.equal(output.cited.length, 0)
      assert.match(output.answer, /independent/i)
      checks.push(output.status)
    } finally {
      x.value = real
    }
  }
  tests.push({ source: d.title, location: x.locator, hash: sha(x.quote), checks })
}
assert.equal(calculate().answer, baseline.answer)
const bank =
  'Which Big 6 bank sold Schwab shares for an after-tax gain, saw rising CET1 and reported adjusted net income declining year-over-year?'
const f = investigate(p, scope, bank)
const audit = independent(evaluate(p, scope), f)
assert.equal(f.status, 'Derived')
assert.equal(audit.disclosures, 4)
assert.equal(audit.originals.lines, 12)
const registry = p.docs.find((d) => d.url?.includes('osfi-bsif.gc.ca'))!
const excluded = ask(p, bank, { ...scope, excluded: [registry.id] })
assert.equal(excluded.status, 'Matches')
console.log(
  JSON.stringify(
    {
      evidence: 'Known public filings; regression and fault injection, never an official dataset.',
      engine: fingerprint().digest,
      original: original?.revision,
      revised: clean.revision,
      pages: clean.pages,
      rows: p.docs.reduce((n, d) => n + d.entries.length, 0),
      temporal: { before, after, controls: { operatingConstraint: true, managementOutlook: true } },
      comparison: {
        status: baseline.status,
        answer: baseline.answer,
        audit: validation,
        tests,
        recovered: true,
      },
      bank: { status: f.status, audit, excluded: excluded.status },
    },
    null,
    2,
  ),
)
