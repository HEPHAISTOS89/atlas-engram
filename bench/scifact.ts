// External binary relevance judgments. No training, no development split,
// no citation text in the results. A row is one paper (title + abstract).
import { rerank } from '../src/engine/analysis/rerank.ts'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { encoder } from './models.ts'
import { distribution, mean, relevance, round, environment } from './metrics.ts'
import { cosine } from '../src/neural/embed.ts'
import { index, retrieve } from '../src/engine/search.ts'
import { candidates } from '../src/neural/candidates.ts'
import { fuse } from '../src/engine/analysis/results.ts'
import { evaluate } from '../src/engine/evidence.ts'
import type { Source } from '../src/engine/model.ts'
const lines = (file: string) =>
  readFileSync('work/scifact/' + file, 'utf8')
    .trim()
    .split(/\r?\n/)
const qrels = new Map<string, Set<string>>()
const id = (n: string) => 't:d:' + n + '/0'
for (const line of lines('qrels/test.tsv').slice(1)) {
  const [q, p, score] = line.split('\t')
  assert.equal(+score, 1)
  if (!qrels.has(q)) qrels.set(q, new Set())
  qrels.get(q)!.add(id(p))
}
const queries = lines('queries.jsonl')
  .map((s) => JSON.parse(s) as { _id: string; text: string })
  .filter((q) => qrels.has(q._id))
const documents = lines('corpus.jsonl').map((s): Source => {
  const { _id, title, text } = JSON.parse(s)
  return {
    id: 'd:' + _id,
    title,
    origin: 'Public',
    valid: '',
    known: '',
    format: 'Abstract',
    text,
    owners: [],
    entries: [{ label: title, quote: text, value: text, locator: 'abstract', prose: true }],
  }
})
assert.equal(queries.length, 300)
assert.equal(documents.length, 5183)
const k = 10,
  t0 = performance.now()
const e = evaluate({ docs: documents, rules: [] })
const idx = index(e),
  ids = [...e.nodes.keys()]
assert.equal(ids.length, documents.length)
for (const refs of qrels.values()) for (const key of refs) assert.ok(e.nodes.has(key))
const t1 = performance.now()
const dense = await encoder()
const vectors: Float32Array[] = []
const all = documents.map(({ title, text }) =>
  (text.includes(title) ? text : title + ' : ' + text).slice(0, 1600),
)
for (let i = 0; i < all.length; i += 128) {
  if (i % 512 === 0) console.error('Indexing', i, 'of', all.length)
  vectors.push(...(await dense.encode(all.slice(i, i + 128))))
}
const t2 = performance.now()
type Scores = Record<'lexical' | 'vector' | 'sparse' | 'hybrid' | 'browser', ReturnType<typeof relevance>>
const results: Array<Scores & { id: string; allMs: number; sparseMs: number }> = []
for (const { _id, text } of queries) {
  const gold = qrels.get(_id)!
  const t = performance.now()
  const sparse = retrieve(e, text, idx)
  const lexical = sparse
    .filter((h) => h.lexical > 0)
    .sort((a, b) => b.lexical - a.lexical || a.id.localeCompare(b.id))
  const start = performance.now()
  const [query] = await dense.encode([text])
  const ranked = ids
    .map((id, i) => ({ id, score: cosine(vectors[i], query) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const limited = new Set(candidates(e, text, sparse).ids)
  const reranked = fuse(
    e,
    sparse,
    ranked.filter((x) => limited.has(x.id)),
  )
  const merged = fuse(e, sparse, ranked)
  const metric = (records: { id: string }[]) =>
    relevance(
      gold,
      records.map((r) => r.id),
      k,
    )
  const end = performance.now()
  results.push({
    id: _id,
    lexical: metric(lexical),
    vector: metric(ranked),
    sparse: metric(sparse),
    hybrid: metric(merged),
    browser: metric(rerank(e, text, reranked)),
    sparseMs: start - t,
    allMs: end - t,
  })
}
await dense.close()
const systems = ['lexical', 'vector', 'sparse', 'hybrid', 'browser'] as const
const output = {
  name: 'SciFact · BEIR test',
  environment: environment(),
  k,
  queries: queries.length,
  papers: documents.length,
  positivePairs: [...qrels.values()].reduce((n, g) => n + g.size, 0),
  methods: Object.fromEntries(systems.map((key) => [key, mean(results.map((r) => r[key]))])),
  indexingMs: { lexical: round(t1 - t0), vector: round(t2 - t1) },
  queryMs: {
    sparse: distribution(results.map((r) => r.sparseMs)),
    allVariants: distribution(results.map((r) => r.allMs)),
  },
  differencesFromLexical: Object.fromEntries(
    systems.slice(1).map((key) => {
      const xs = results.map((r) => r[key].ndcg - r.lexical.ndcg)
      return [
        key,
        {
          better: xs.filter((x) => x > 0).length,
          worse: xs.filter((x) => x < 0).length,
          tied: xs.filter((x) => x === 0).length,
        },
      ]
    }),
  ),
  missedByBrowser: results.filter((r) => !r.browser.hit).map((r) => r.id),
  peakRSSBytes: process.resourceUsage().maxRSS * 1024,
}
console.log(JSON.stringify(output, null, 2))
