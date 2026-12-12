// Frozen sampling rule: the 160 smallest SHA-256s of the original problem
// IDs in each partition. Neither the question nor answer text is published.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import * as ort from 'onnxruntime-web/wasm'
import { vocabulary, answerSpan, minimumMargin } from '../src/neural/reader.ts'
import { environment, round, distribution } from './metrics.ts'
import { index, retrieve } from '../src/engine/search.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { makeProject, type Source } from '../src/engine/model.ts'
import { parseText } from '../src/engine/ingest.ts'
import assert from 'node:assert/strict'

type Row = { id: string; question: string; is_impossible: boolean; answers: { text: string }[] }
type Article = { title: string; paragraphs: { context: string; qas: Row[] }[] }
const digest = (s: Uint8Array | string) => createHash('sha256').update(s).digest('hex')
const weights = readFileSync('public/reader/reader-int8.onnx')
const text = readFileSync('work/dev-v2.0.json')
assert.equal(digest(text), '80a5225e94905956a6446d296ca1093975c4d3b3260f1d6c8f68bc2ab77182d8')
const corpus: Article[] = JSON.parse(text.toString()).data
const all = corpus.flatMap((paper, a) =>
  paper.paragraphs.flatMap(({ qas, context }, b) =>
    qas.map((q) => ({ q, a, b, context, h: digest(q.id) })),
  ),
)
const sample = ([true, false] as const).flatMap((choice) =>
  all
    .filter((x) => x.q.is_impossible === choice)
    .sort((a, b) => (a.h < b.h ? -1 : a.h > b.h ? 1 : 0))
    .slice(0, 160),
)
const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^_{|}~\x60-]/g, '')
    .replace(/\b(a|an|the)\b/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
function grade(candidate: string, gold: string[]) {
  const a = clean(candidate)
  const exact = gold.some((g) => clean(g) === a)
  const f1 = Math.max(
    ...gold.map((g) => {
      const b = clean(g)
      if (!a || !b) return Number(a === b)
      const pending = b.split(' '),
        n = pending.length
      let hit = 0
      for (const word of a.split(' ')) {
        const at = pending.indexOf(word)
        if (at < 0) continue
        pending.splice(at, 1)
        hit++
      }
      return (hit * 2) / (n + a.split(' ').length)
    }),
  )
  return { exact, f1, abstained: candidate === '' }
}
function create(a: number) {
  const p = makeProject('study', 'Reading only')
  p.docs = corpus[a].paragraphs.map((r, i): Source => ({
    ...parseText(r.context),
    id: 'd:' + i,
    title: corpus[a].title,
    origin: 'Public',
    owners: [],
    known: '2020-01-01',
    valid: '2020-01-01',
  }))
  const e = evaluate(p)
  return { e, idx: index(e) }
}
const archives = new Map<number, ReturnType<typeof create>>()
ort.env.wasm.numThreads = 1
ort.env.logLevel = 'error'
const start = performance.now()
const session = await ort.InferenceSession.create(new Uint8Array(weights), { executionProviders: ['wasm'] })
const vocab = vocabulary(readFileSync('public/reader/vocab.txt', 'utf8'))
const loadMs = round(performance.now() - start)
async function check({ q, a, b, context }: (typeof sample)[number]) {
  const gold = q.is_impossible ? [''] : q.answers.map((x) => x.text)
  const t = performance.now()
  const response = await answerSpan(session, vocab, q.question, context)
  const oracle = grade(response ? context.slice(response.from, response.to) : '', gold)
  const t1 = performance.now()
  if (!archives.has(a)) archives.set(a, create(a))
  const { e, idx } = archives.get(a)!
  const hits = retrieve(e, q.question, idx)
    .filter((x) => x.id.startsWith('t:'))
    .slice(0, 4)
  let matched = false,
    best = '',
    maximum = -Infinity
  for (const hit of hits) {
    const ref = e.nodes.get(hit.id)!.refs[0]
    matched ||= ref.doc === 'd:' + b
    const quote = e.byId.get(ref.doc)!.entries[ref.index].quote
    const span = await answerSpan(session, vocab, q.question, quote)
    if (span && span.margin > maximum) {
      best = quote.slice(span.from, span.to)
      maximum = span.margin
    }
  }
  return {
    id: q.id,
    impossible: q.is_impossible,
    matched,
    oracle,
    paragraphMs: round(t1 - t),
    retrieved: grade(best, gold),
    searchAndReadMs: round(performance.now() - t1),
  }
}
const rows: Awaited<ReturnType<typeof check>>[] = []
try {
  for (const row of sample) {
    rows.push(await check(row))
    if (rows.length % 40 === 0) console.error(rows.length, 'of', sample.length)
  }
} finally {
  await session.release()
}
const summary = (type: 'oracle' | 'retrieved') => {
  const positive = rows.filter((x) => !x.impossible)
  const impossible = rows.filter((x) => x.impossible)
  return {
    total: rows.length,
    exact: rows.filter((x) => x[type].exact).length,
    meanF1: round(rows.reduce((s, x) => s + x[type].f1, 0) / rows.length),
    answerable: positive.length,
    answerableExact: positive.filter((x) => x[type].exact).length,
    missed: positive.filter((x) => x[type].abstained).length,
    unanswerable: impossible.length,
    abstentions: impossible.filter((x) => x[type].abstained).length,
    plausibleYetUnanswerable: impossible.filter((x) => !x[type].abstained).length,
    returned: rows.filter((x) => !x[type].abstained).length,
    latencyMs: distribution(rows.map((r) => (type === 'oracle' ? r.paragraphMs : r.searchAndReadMs))),
  }
}
console.log(
  JSON.stringify(
    {
      runtime: environment(),
      model: digest(weights),
      loadMs,
      minimumMargin,
      description:
        'SQuAD 2 dev; 160 answerable and 160 unanswerable, fixed SHA-256 ordering of ids. Known paragraph vs top four text fragments within its article using the sparse retriever. Some in-document nulls may be answered elsewhere in that article. Development sample, not a hidden test. No evidence certification.',
      elapsedMs: round(performance.now() - start),
      knownPassage: summary('oracle'),
      retrieved: summary('retrieved'),
      inFirstFour: rows.filter((x) => !x.impossible && x.matched).length,
      rows,
    },
    null,
    2,
  ),
)
