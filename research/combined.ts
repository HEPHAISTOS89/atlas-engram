// Generic two-issuer replay with the independent judge's original sealed
// expectations. The runner only receives the sources and original prompts.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadSources } from './filings.ts'
import { digest, fingerprint } from './transfer.ts'
import { ask, readResearch } from '../mcp/client.ts'
import { key } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'

const dir = process.argv[2] || 'work/judge2'
const manifest = join(dir, 'reference.json')
assert.equal(digest(manifest), '66eaad65b9a0c3648211acef5fbb0709fc6ae1457185df246688969816d28e28')
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const gold = JSON.parse(readFileSync(manifest, 'utf8'))
const inputs = gold.documents as {
  id: string
  source: { entity: string; title: string; url: string; valid: string; known: string }
  receipt: { sha256: string; textSHA256: string }
}[]
const files = inputs.map((x) => ({ ...x.source, file: x.id + '.pdf' }))
files.forEach((f, i) => assert.equal(digest(join(dir, f.file)), inputs[i].receipt.sha256))
const sources = await loadSources(dir, files)
sources.forEach((s, i) => assert.equal(sha(s.text), inputs[i].receipt.textSHA256))
async function run() {
  const root = mkdtempSync(join(tmpdir(), 'atlas-replay-'))
  try {
    const path = join(root, 'packet.json')
    writeFileSync(path, JSON.stringify({ sources }, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    return await readResearch(path)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
const { project, revision, pages } = await run()
assert.equal(revision, '89047dc0562549c96d12081d11a64632bf5dd10db8641356ca298a1c37b5640d')
const e = evaluate(project, gold.scope)
const cells = []
const observed = []
for (const q of [...gold.questions, gold.cross, ...gold.controls]) {
  const task = q.from ? gold.questions.find((x: { id: string }) => x.id === q.from) : q
  const lens = { ...gold.scope }
  if (q.known) lens.known = q.known
  if (q.doc)
    lens.excluded = project.docs
      .filter((d) => d.url === inputs.find((x) => x.id === q.doc)?.source.url)
      .map((d) => d.id)
  const result = ask(project, task.question, lens)
  assert.equal(result.status, q.from ? 'Unknown' : task.status, q.id)
  if (result.status === 'Unknown') assert.equal(result.citations.length, 0)
  if (!q.from && task.kind === 'growth') {
    for (const [metric, rate] of Object.entries<number>(task.rates))
      assert.ok(result.answer.includes(metric + ' ' + rate.toFixed(4) + '%'))
    assert.ok(
      result.answer.includes(
        task.leader + ' had the higher rate by ' + Number(task.absoluteGapPP).toFixed(4) + ' pp',
      ),
    )
    for (const c of gold.cells) {
      if (!task.scope.includes(c.doc)) continue
      const input = inputs.find((x) => x.id === c.doc)!
      const label = input.source.entity + ' · ' + c.metric + ' ' + c.period
      const n = e.nodes.get(key(label))
      assert.equal(n?.status, 'Reported')
      assert.equal(n?.unit, c.unit)
      assert.equal(n?.value, c.amount)
      const loc = 'Page ' + c.primary.page + ' · Line ' + c.primary.line + ' · ' + c.period + ' (header '
      const hit = result.citations.find(
        (x) =>
          x.url === input.source.url &&
          x.locator.startsWith(loc) &&
          x.locator.includes('units ' + c.primary.units + ')') &&
          sha(x.quote) === c.primary.sha256,
      )
      assert.ok(hit, c.id)
      cells.push({
        id: c.id,
        label,
        value: n?.value,
        unit: n?.unit,
        locator: hit.locator,
        hash: c.primary.sha256,
      })
    }
  }
  if (!q.from && task.kind === 'transaction') {
    assert.equal(new Date(result.answer + ' UTC').toISOString().slice(0, 10), task.date)
    const { page, line, sha256 } = task.primary
    assert.ok(
      result.citations.some((x) => {
        const m = x.locator.match(/^Page (\d+) · Line (\d+)(?:–(\d+))?$/)
        if (!m || +m[1] !== page || +m[2] > line || Number(m[3] || m[2]) < line) return false
        return sha(x.quote.split('\n')[line - Number(m[2])] || '') === sha256
      }),
    )
  }
  if (task.kind === 'cross')
    assert.ok(result.answer.includes(task.leader + ' (' + Number(task.rate).toFixed(4) + '%)'))
  observed.push({
    id: q.id,
    status: result.status,
    answer: result.answer,
    citations: result.citations.map((x) => ({ url: x.url, locator: x.locator, hash: sha(x.quote) })),
  })
}
assert.equal(cells.length, 8)
assert.equal(observed.length, 9)
console.log(
  JSON.stringify(
    {
      type: 'repair replay only',
      engine: fingerprint().digest,
      reference: digest(manifest),
      revision,
      pages,
      cells,
      observed,
    },
    null,
    2,
  ),
)
