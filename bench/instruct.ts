import { readFileSync } from 'node:fs'
import { battery, agrees } from '../src/evaluation/battery.ts'
import { environment, distribution } from './metrics.ts'
import assert from 'node:assert/strict'
type Response = {
  id: string
  method: string
  text: string
  ms: number
  usage: { prompt_tokens: number; completion_tokens: number }
  finish: string
}
const results = JSON.parse(readFileSync(process.argv[2], 'utf8')) as {
  modelSha256: string
  loadSeconds: number
  threads: number
  outputs: Response[]
}
const probes = battery(Number(process.argv[3] || 401))
const summary = Object.fromEntries(
  ['vector', 'graphTime'].map((method) => {
    const rows = results.outputs.filter((r) => r.method === method)
    assert.equal(rows.length, probes.length)
    const graded = probes.map((p) => {
      const row = rows.find((r) => r.id === p.id)
      assert.ok(row)
      return { ...row, kind: p.kind, right: agrees(p, row.text) }
    })
    return [
      method,
      {
        total: graded.length,
        correct: graded.filter((r) => r.right).length,
        byCategory: Object.fromEntries(
          [...new Set(graded.map((r) => r.kind))].map((kind) => {
            const items = graded.filter((r) => r.kind === kind)
            return [kind, { total: items.length, correct: items.filter((r) => r.right).length }]
          }),
        ),
        latencyMs: distribution(graded.map((x) => x.ms)),
        truncated: graded.filter((r) => r.finish === 'length').length,
        inputTokens: graded.reduce((n, r) => n + r.usage.prompt_tokens, 0),
        outputTokens: graded.reduce((n, r) => n + r.usage.completion_tokens, 0),
        results: graded.map(({ id, text, right }) => ({ id, text, right })),
      },
    ]
  }),
)
console.log(
  JSON.stringify(
    {
      runtime: environment(),
      loadSeconds: results.loadSeconds,
      modelSha256: results.modelSha256,
      threads: results.threads,
      summary,
    },
    null,
    2,
  ),
)
