// FinQA development retrieval, not answer/program execution. The model sees
// only the question and original document rows. In particular do not read
// upstream system rankings, gold answer text, programs or human explanations.
import { rerank } from '../src/engine/analysis/rerank.ts'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { encoder } from './models.ts'
import { environment, mean, relevance, round } from './metrics.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { retrieve } from '../src/engine/search.ts'
import { candidates, candidateText } from '../src/neural/candidates.ts'
import { cosine } from '../src/neural/embed.ts'
import { clip, entryKey, type Source } from '../src/engine/model.ts'
import { fuse } from '../src/engine/analysis/results.ts'

type Example = {
  id: string
  pre_text: string[]
  post_text: string[]
  table: string[][]
  qa: { question: string; gold_inds: Record<string, string> }
}
function rows(d: Example) {
  const entries = [...d.pre_text, ...d.post_text].map((s, i) => ({ locator: 'text_' + i, quote: s }))
  const cells = d.table.map((r, i) => {
    const [field, ...rest] = r
    // Every cell retains its row identifier. Header row zero can itself
    // be evidence; four annotations in this split refer to it.
    const quote = i
      ? [field, ...rest.map((v, j) => d.table[0][j + 1] + ': ' + v)].join(' | ')
      : r.join(' | ')
    return { locator: 'table_' + i, quote }
  })
  const doc: Source = {
    id: 'd:page',
    title: '',
    format: 'Text',
    origin: 'Public',
    text: '',
    valid: '',
    known: '',
    owners: [],
    entries: [...entries, ...cells].map((r) => ({
      ...r,
      prose: true,
      label: clip(r.quote, 62),
      value: r.quote,
    })),
  }
  return doc
}
const started = performance.now()
const bytes = readFileSync('work/fin-dev.json')
const digest = createHash('sha256').update(bytes).digest('hex')
assert.equal(digest, 'a847fb7e0d61a3125a1e2909852df6b89f1ee64d2c5ff1bf689e332214deee51')
const examples: Example[] = JSON.parse(bytes.toString('utf8'))
const dense = await encoder()
const cache = new Map<string, Float32Array>()
type Retrieval = ReturnType<typeof relevance> & { allThree: number; allFive: number }
type Score = { candidates: number; bounded: number; relevant: number } & Record<
  'lexical' | 'vector' | 'sparse' | 'hybrid' | 'atlas',
  Retrieval
>
const scores: Score[] = []
for (const d of examples) {
  const doc = rows(d)
  const e = evaluate({ docs: [doc], rules: [] })
  const q = d.qa.question
  const sparse = retrieve(e, q)
  const lexical = sparse
    .filter((x) => x.lexical > 0)
    .sort((a, b) => b.lexical - a.lexical || a.id.localeCompare(b.id))
  const { ids, phrases } = candidates(e, q, sparse)
  const labels = new Map(doc.entries.map((x, i) => [entryKey(doc, i), x.locator]))
  const all = [...labels.keys()]
  // Use identical passage strings (including the clipped heading used by
  // the production reranker), not body-only vectors for one baseline.
  const full = all.map((id) => candidateText(e, id))
  const missing = [...new Set([q, ...full, ...phrases].filter((x) => !cache.has(x)))]
  if (missing.length) (await dense.encode(missing)).forEach((v, i) => cache.set(missing[i], v))
  const query = cache.get(q)!
  const rank = (keys: string[], items: string[]) =>
    keys
      .map((id, i) => ({ id, score: cosine(cache.get(items[i])!, query) }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const vector = rank(all, full)
  const bounded = fuse(e, sparse, rank(ids, phrases))
  const hybrid = fuse(e, sparse, vector)
  const gold = new Set(Object.keys(d.qa.gold_inds))
  assert.ok(gold.size > 0)
  for (const target of gold) assert.ok(doc.entries.some((r) => r.locator === target))
  const grade = (ranked: { id: string }[]) => {
    const list = ranked.map((x) => labels.get(x.id)!)
    const m = relevance(gold, list, 3)
    return {
      ...m,
      allThree: Number(m.recall === 1),
      allFive: Number(relevance(gold, list, 5).recall === 1),
    }
  }
  scores.push({
    candidates: labels.size,
    bounded: ids.length,
    relevant: gold.size,
    lexical: grade(lexical),
    vector: grade(vector),
    sparse: grade(sparse),
    hybrid: grade(hybrid),
    atlas: grade(rerank(e, q, bounded)),
  })
  if (scores.length % 50 === 0) console.error('FinQA ·', scores.length, '/', examples.length)
}
await dense.close()
const summarize = (xs: typeof scores) => ({
  n: xs.length,
  methods: Object.fromEntries(
    (['lexical', 'vector', 'sparse', 'hybrid', 'atlas'] as const).map((k) => [
      k,
      mean(xs.map((r) => r[k])),
    ]),
  ),
})
const gain = scores.filter((x) => x.atlas.recall > x.lexical.recall).length
const loss = scores.filter((x) => x.atlas.recall < x.lexical.recall).length
console.log(
  JSON.stringify(
    {
      runtime: environment(),
      sha256: digest,
      split: 'FinQA dev · rows within a known filing page; no answer generation',
      k: 3,
      ...summarize(scores),
      needsMultipleRows: summarize(scores.filter((x) => x.relevant > 1)),
      totalRows: scores.reduce((s, x) => s + x.candidates, 0),
      relevantRows: scores.reduce((s, x) => s + x.relevant, 0),
      boundedCases: scores.filter((x) => x.candidates > x.bounded).length,
      differencesInRecallVsLexical: { gain, loss, tie: scores.length - gain - loss },
      seconds: round((performance.now() - started) / 1000),
      peakRSSBytes: process.resourceUsage().maxRSS * 1024,
    },
    null,
    2,
  ),
)
