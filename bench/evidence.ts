// Questions and rationale sentences from the original SciFact development set.
// This is retrieval *within* the cited papers, not a new collection or a
// claim of zero-shot generalization. The NLI task below is separate.
import { readFileSync } from 'node:fs'
import { encoder, nli } from './models.ts'
import { mean, round, environment, distribution, relevance } from './metrics.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { retrieve } from '../src/engine/search.ts'
import { candidates } from '../src/neural/candidates.ts'
import { cosine } from '../src/neural/embed.ts'
import { type Source } from '../src/engine/model.ts'
import { fuse } from '../src/engine/analysis/results.ts'
import { clip } from '../src/engine/model.ts'
const rows = <T>(file: string): T[] =>
  readFileSync('work/data/' + file + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
type Example = { sentences: number[]; label: 'SUPPORT' | 'CONTRADICT' }
type Claim = { id: number; claim: string; cited_doc_ids: number[]; evidence: Record<string, Example[]> }
const queries = rows<Claim>('claims_dev')
const papers = new Map(
  rows<{ doc_id: number; title: string; abstract: string[] }>('corpus').map((d) => [d.doc_id, d]),
)
const dense = await encoder()
const classifier = await nli()
const start = performance.now()
const seen = new Map<string, Float32Array>()
const retrieval = []
const calls: Array<Awaited<ReturnType<typeof judge>> & { q: number; gold: string }> = []
async function judge(context: string, claim: string) {
  const t = performance.now()
  const result = await classifier.read(context, claim)
  const ready = result.score >= 0.8 && !result.truncated
  const predicted =
    !ready || result.label === 'neutral'
      ? 'unclear'
      : result.label === 'entailment'
        ? 'SUPPORT'
        : 'CONTRADICT'
  return { predicted, truncated: result.truncated, score: round(result.score), ms: performance.now() - t }
}
const idOf = (paper: string | number, index: number) => 't:d:' + paper + '/' + index
for (const item of queries) {
  const sources: Source[] = []
  const gold = new Set<string>()
  for (const id of new Set([...item.cited_doc_ids, ...Object.keys(item.evidence).map(Number)])) {
    const paper = papers.get(id)!
    sources.push({
      id: 'd:' + id,
      origin: 'Public',
      format: 'Abstract',
      title: paper.title,
      text: paper.abstract.join(' '),
      owners: [],
      valid: '',
      known: '',
      entries: paper.abstract.map((s, i) => ({
        prose: true,
        label: clip(s, 62),
        value: s,
        quote: s,
        locator: 'Sentence ' + (i + 1),
      })),
    })
    for (const group of item.evidence[id] || []) {
      const context = group.sentences
        .map((i) => {
          gold.add(idOf(id, i))
          const text = paper.abstract[i]
          if (!text) throw Error('Missing gold sentence')
          return text
        })
        .join(' ')
      calls.push({ q: item.id, gold: group.label, ...(await judge(context, item.claim)) })
    }
  }
  if (!gold.size) {
    // A cited paper without a rationale means unannotated evidence. Do not
    // label it an actual neutral premise. Evaluate abstention on top match.
    const e = evaluate({ docs: sources, rules: [] })
    const first = retrieve(e, item.claim)[0]
    if (first)
      calls.push({
        q: item.id,
        gold: 'UNLABELED',
        ...(await judge(String(e.nodes.get(first.id)!.value), item.claim)),
      })
    continue
  }
  const e = evaluate({ docs: sources, rules: [] })
  const { phrases, ids } = candidates(e, item.claim)
  const missing = [...new Set([item.claim, ...phrases].filter((s) => !seen.has(s)))]
  ;(await dense.encode(missing)).forEach((vec, i) => seen.set(missing[i], vec))
  const q = seen.get(item.claim)!
  const ranked = ids
    .map((id, i) => ({ id, score: cosine(seen.get(phrases[i])!, q) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  const sparse = retrieve(e, item.claim)
  const lexical = sparse
    .filter((x) => x.lexical > 0)
    .sort((a, b) => b.lexical - a.lexical || a.id.localeCompare(b.id))
  const hybrid = fuse(e, sparse, ranked)
  const grade = (list: { id: string }[]) =>
    relevance(
      gold,
      list.map((x) => x.id),
      3,
    )
  retrieval.push({
    lexical: grade(lexical),
    vector: grade(ranked),
    hybrid: grade(hybrid),
    relevant: gold.size,
    candidates: ids.length,
  })
  if (retrieval.length % 30 === 0)
    console.error('Scored', retrieval.length, 'retrieval cases and', calls.length, 'NLI pairs.')
}
await dense.close()
await classifier.close()
const gold = calls.filter((r) => r.gold !== 'UNLABELED')
const yes = gold.filter((r) => r.predicted !== 'unclear')
const tp = gold.filter((r) => r.gold === 'CONTRADICT' && r.predicted === 'CONTRADICT').length
const pos = gold.filter((r) => r.gold === 'CONTRADICT').length
const predicted = gold.filter((r) => r.predicted === 'CONTRADICT').length
const right = yes.filter((r) => r.predicted === r.gold).length
console.log(
  JSON.stringify(
    {
      environment: environment(),
      seconds: round((performance.now() - start) / 1000),
      passage: {
        k: 3,
        condition: 'Sentences in cited papers, questions with rationales only',
        queries: retrieval.length,
        candidates: retrieval.reduce((n, x) => n + x.candidates, 0),
        relevant: retrieval.reduce((n, x) => n + x.relevant, 0),
        lexical: mean(retrieval.map((x) => x.lexical)),
        vector: mean(retrieval.map((x) => x.vector)),
        hybrid: mean(retrieval.map((x) => x.hybrid)),
      },
      nli: {
        condition:
          'Human rationale spans against their claims. One pair per rationale; correlated examples. Label order: support, contradict, unclear.',
        threshold: 0.8,
        total: gold.length,
        confident: yes.length,
        correct: right,
        unconditional: round(right / gold.length),
        selective: round(right / yes.length),
        contradiction: {
          gold: pos,
          predicted,
          truePositive: tp,
          precision: round(tp / predicted),
          recall: round(tp / pos),
        },
        matrix: Object.fromEntries(
          ['SUPPORT', 'CONTRADICT', 'UNLABELED'].map((g) => [
            g,
            ['SUPPORT', 'CONTRADICT', 'unclear'].map(
              (p) => calls.filter((x) => x.gold === g && x.predicted === p).length,
            ),
          ]),
        ),
        unlabeledNote:
          'Separately, a top lexical/concept sentence for claims with no gold evidence. Not a labeled neutral class.',
        latencyMs: distribution(calls.map((r) => r.ms)),
        truncated: calls.filter((r) => r.truncated).length,
        errorIds: [...new Set(yes.filter((x) => x.predicted !== x.gold).map((x) => x.q))],
      },
      peakRSSBytes: process.resourceUsage().maxRSS * 1024,
    },
    null,
    2,
  ),
)
