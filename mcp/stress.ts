// Scale the decoy set, not the count of real filings. Build the noise outside
// the engine so it has no information about which data should be ignored.
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { readResearch, ask } from './client.ts'
const dir = mkdtempSync(join(tmpdir(), 'atlas-noise-'))
try {
  const { sources } = JSON.parse(readFileSync('public/research/held-out.atlas.json', 'utf8'))
  const noise = Array.from({ length: 100 }, (_, i) => ({
    title: 'Scenario memo ' + i,
    valid: '2024-01-01',
    known: '2024-02-01',
    format: 'Text',
    text: Array.from({ length: 100 }, (_, j) =>
      [
        'Planning group ' + i + ' session ' + j + ' reviewed net income expectations from 2023 to 2024.',
        'The forecast for aircraft leases was debated. No verified annual result was provided.',
        'The committee compared operating income, expenses, revenue and cash from operations.',
        'Members requested another discussion after the report and a revised plan for ' +
          (100 + i * j) +
          ' tickets.',
      ].join(' '),
    ).join('\n'),
  }))
  for (let i = 0; i < sources.length; i++) noise.splice(3 + i * 21, 0, sources[i])
  const file = join(dir, 'case.atlas.json'),
    data = JSON.stringify({ sources: noise })
  writeFileSync(file, data)
  const t = performance.now(),
    { project, pages } = await readResearch(file),
    t1 = performance.now()
  const result = ask(project, 'Net income growth from 2023 to 2024')
  const t2 = performance.now()
  assert.match(result.answer, /68\.0851%/)
  assert.equal(result.status, 'Derived')
  assert.deepEqual(result.citations.map((x) => x.quote).sort(), [
    'Net income 2023: 235000000 USD',
    'Net income 2024: 395000000 USD',
  ])
  console.log(
    JSON.stringify({
      pass: true,
      documents: noise.length,
      pages,
      syntheticDistractors: 10000,
      secFacts: 20,
      bytes: Buffer.byteLength(data),
      loadMs: Math.round(t1 - t),
      questionMs: Math.round(t2 - t1),
      answer: result.answer,
      sources: result.citations.map((x) => x.title),
    }),
  )
} finally {
  rmSync(dir, { recursive: true })
}
