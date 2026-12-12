import assert from 'node:assert/strict'
import { cpus, platform, arch } from 'node:os'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { cleared, key, makeProject } from '../src/engine/model.ts'
import { index, retrieve } from '../src/engine/search.ts'
import { worlds } from '../src/engine/worlds.ts'
import { challenge, verifyReview } from '../src/engine/review.ts'
import { layout } from '../src/ui/graphLayout.ts'

const scope = { ...cleared(), known: '2026-12-11', valid: '2026-12-11' }
const f = (n: number) => Number(n.toFixed(3))
function measure(rounds: number, job: (i: number) => unknown) {
  for (let i = 0; i < 3; i++) job(i)
  const times = Array.from({ length: rounds }, (_, i) => {
    const start = performance.now()
    job(i)
    return performance.now() - start
  }).sort((a, b) => a - b)
  const p = (percent: number) => f(times[Math.ceil(percent * rounds) - 1])
  return { n: rounds, p50_ms: p(0.5), p95_ms: p(0.95) }
}
// This is an exposed diagnostic set, not a blind benchmark. Deliberately mixes
// paraphrases, dates, phrases, non-target terms and shared vocabulary.
const relevance: [number, string, string][] = [
  [0, 'research and development FY2024', key('R&D FY2024')],
  [0, 'sales in 2020', key('Revenue FY2020')],
  [0, 'gross margin 2025', 'r:margin2025'],
  [0, 'year over year revenue increase 2026', 'r:rev2026'],
  [0, 'operating profit FY2023', key('Operating income FY2023')],
  [1, 'wattage of reference', key('Reference power')],
  [1, 'chamber heat', key('Chamber temperature')],
  [1, 'output gain', 'r:lift'],
  [1, 'correction wattage', key('Offset correction')],
  [1, 'required gain', key('Required gain')],
  [2, 'LTS backport duration', 'r:lag'],
  [2, 'commit 26.0.0', key('Commit 26.0.0')],
  [2, 'same pull request', 'r:same'],
  [2, 'transform flag lifetime', 'r:lifetime'],
  [2, 'stable on Krypton', key('Stable on Krypton')],
  [3, 'available places', 'r:seats'],
  [3, 'funding ceiling', key('Grant ceiling')],
  [3, 'orientation date', key('Orientation')],
  [3, 'teaching expenses', key('Teaching cost')],
  [3, 'budget headroom', 'r:surplus'],
]
const ranks = relevance.map(([i, q, id]) => {
  const e = evaluate(worlds[i], scope)
  assert.ok(e.nodes.has(id), 'invalid judgment: ' + id)
  return retrieve(e, q).findIndex((hit) => hit.id === id) + 1
})
const cases = worlds.map((p) => investigate(p, scope, p.question))
const reviews = worlds.flatMap((project, i) =>
  (['withdrawal', 'chronology'] as const).map((kind) => {
    const brief = { kind, project, run: cases[i] },
      proposed = challenge(brief)
    return verifyReview(brief, proposed) && proposed.changed.length > 0
  }),
)
const corpus = JSON.stringify({
  sources: Array.from({ length: 100 }, (_, i) => ({
    title: 'District ' + i,
    known: '2026-01-15',
    valid: '2026-01-01',
    text: Array.from(
      { length: 100 },
      (_, j) => 'District ' + i + ' meter ' + j + ': ' + (i * 100 + j) + ' W',
    ).join('\n'),
  })),
})
const project = { ...makeProject('bench', 'Synthetic meter readings'), docs: parseCollection(corpus) }
const e = evaluate(project, scope),
  idx = index(e)
const probe = (i: number) => 'District ' + ((i * 41) % 100) + ' meter ' + ((i * 37) % 100)
const query = 'District 72 meter 83 minus District 71 meter 80'
assert.equal(e.nodes.size, 10_000)
assert.equal(investigate(project, scope, query).answer, 'Result: 103 W')
const sampleMaps = worlds.map((w) => evaluate(w, scope))
const timing = {
  parse: measure(15, () => parseCollection(corpus)),
  evaluate: measure(25, () => evaluate(project, scope)),
  buildIndex: measure(12, () => index(e)),
  rankedSearch: measure(50, (i) => assert.equal(retrieve(e, probe(i), idx)[0].id, key(probe(i)))),
  investigateFresh: measure(12, () =>
    assert.equal(investigate(project, scope, query).answer, 'Result: 103 W'),
  ),
  focusGraph: measure(100, (i) => layout(sampleMaps[i % 4], worlds[i % 4].focus, false, false)),
}
console.log(
  JSON.stringify(
    {
      runtime: { node: process.version, platform: platform(), arch: arch(), cpu: cpus()[0]?.model },
      retrieval: {
        judgments: relevance.length,
        top1: ranks.filter((r) => r === 1).length,
        top3: ranks.filter((r) => r > 0 && r <= 3).length,
        mrr: f(ranks.reduce((s, r) => s + (r ? 1 / r : 0), 0) / ranks.length),
        missesAt1: relevance.flatMap(([, q], i) =>
          ranks[i] === 1 ? [] : [{ query: q, rank: ranks[i] || 'not retrieved' }],
        ),
      },
      caseQuestions: {
        n: 4,
        derived: cases.filter((c) => c.status === 'Derived').length,
        counterexamplesAttempted: reviews.length,
        changesReproduced: reviews.filter(Boolean).length,
      },
      corpus: { documents: 100, syntheticFields: e.nodes.size, bytes: Buffer.byteLength(corpus) },
      timing,
      note: '3 warm-ups per operation. Ranked search reuses an index. Graph uses four smaller demo cases. No DOM, worker startup, disk, neural or MCP I/O included.',
    },
    null,
    2,
  ),
)
