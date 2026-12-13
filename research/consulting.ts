// Controlled replay, *not* an independent first exposure. The reference is
// supplied only to this checker. No year, cell or event hints go to ingestion.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { loadSources } from './filings.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { readResearch } from '../mcp/client.ts'
import { digest, fingerprint } from './transfer.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { key } from '../src/engine/model.ts'
import { entityOf } from '../src/engine/intake/measure.ts'
import { ask } from '../mcp/client.ts'
const dir = process.argv[2] || 'work/judge'
const gold = join(dir, 'reference.json')
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
type Locator = { page: number; line: number; unitLine?: number; headerLine?: number; sha256: string }
type Cell = {
  id: string
  period: string
  metric: string
  unit: string
  amount: number
  ref: Locator
  alt?: Locator[]
}
assert.equal(digest(gold), '6bbf3b634ca99b84d1cddffd723c40b7ccca1e9ef152a0dc2bf74d08a257c194')
const ref = JSON.parse(readFileSync(gold, 'utf8'))
const file = 'source.pdf'
assert.equal(digest(join(dir, file)), ref.receipt.sha256)
const data = await loadSources(dir, [{ ...ref.input, file }])
assert.equal(sha(data[0].text), ref.receipt.extractedSha256)
// MCP revisions hash the file, including the original whitespace.
const dirTemp = mkdtempSync(join(tmpdir(), 'consulting-'))
const fileTemp = join(dirTemp, 'case.atlas.json')
async function serve() {
  try {
    writeFileSync(fileTemp, JSON.stringify({ sources: data }, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    return await readResearch(fileTemp)
  } finally {
    rmSync(dirTemp, { recursive: true, force: true })
  }
}
const { project, revision, pages } = await serve()
assert.equal(revision, '5ef90cb94940804950c32f640a1b51c22a4e71c0155e88bb506d1c44357a2030')
const e = evaluate(project, ref.asOf)
const comparison = ask(project, ref.comparison.question, ref.asOf)
const unknown = ask(project, ref.unknown.question, ref.asOf)
const event = ask(project, ref.event.question, ref.asOf)
const before = ask(project, ref.comparison.question, { ...ref.asOf, known: '2026-02-24' })
const removed = ask(project, ref.event.question, { ...ref.asOf, excluded: project.docs.map((d) => d.id) })
const location = (l: Locator) => 'Page ' + l.page + ' · Line ' + l.line
const cells = ref.cells.map((c: Cell) => {
  const label = entityOf(ref.input.entity) + ' · ' + c.metric + ' ' + c.period
  const n = e.nodes.get(key(label))
  assert.equal(n?.status, 'Reported')
  assert.equal(n?.value, c.amount)
  assert.equal(n?.unit, c.unit)
  const hits = comparison.citations.filter((x) =>
    [c.ref, ...(c.alt || [])].some(
      (r) =>
        x.locator ===
          location(r) + ' · ' + c.period + ' (header ' + r.headerLine + ', units ' + r.unitLine + ')' &&
        x.value === c.amount &&
        x.unit === c.unit &&
        sha(x.quote) === r.sha256,
    ),
  )
  assert.ok(hits.length)
  return { id: c.id, label, amount: n?.value, unit: n?.unit, locators: hits.map((h) => h.locator) }
})
assert.equal(comparison.status, ref.comparison.status)
for (const [metric, percent] of Object.entries<number>(ref.comparison.ratesPct))
  assert.ok(comparison.answer.includes(metric + ' ' + percent.toFixed(4) + '%'))
assert.ok(
  comparison.answer.includes(
    ref.comparison.leader + ' had the higher rate by ' + ref.comparison.gapPP.toFixed(4) + ' pp',
  ),
)
for (const x of [unknown, before, removed]) {
  assert.equal(x.status, 'Unknown')
  assert.equal(x.citations.length, 0)
}
assert.equal(event.status, ref.event.status)
assert.equal(new Date(event.answer + ' UTC').toISOString().slice(0, 10), ref.event.date)
for (const r of ref.event.refs as Locator[])
  assert.ok(event.citations.some((x) => x.locator === location(r) && sha(x.quote) === r.sha256))
const queries = [comparison, unknown, event, before, removed].map(({ status, answer, citations }, i) => ({
  id: ['Q1', 'Q2', 'Q3', 'C1', 'C2'][i],
  status,
  answer,
  citations: citations.map(({ locator, quote }) => ({ locator, hash: sha(quote) })),
}))
console.log(
  JSON.stringify(
    {
      type: 'repair replay only',
      engine: fingerprint().digest,
      reference: digest(gold),
      sha256: ref.receipt.sha256,
      revision,
      pages,
      cells,
      queries,
    },
    null,
    2,
  ),
)
