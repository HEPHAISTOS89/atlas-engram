import { writeFileSync } from 'node:fs'
// Compare retrieval units on a common task. Retrieval-only methods do not get
// an answer score. RAG uses exactly the vector top five, then greedy FLAN-T5.
// As an ablation, rerun the same generator on graph-and-time selected evidence.
import { mean, relevance, round, distribution, environment } from './metrics.ts'
import { t5, encoder } from './models.ts'
import { battery, agrees, score, refKey, type Probe } from '../src/evaluation/battery.ts'
import { investigate } from '../src/engine/investigate.ts'
import { index, retrieve } from '../src/engine/search.ts'
import { candidates } from '../src/neural/candidates.ts'
import { cosine } from '../src/neural/embed.ts'
import { evaluate, provenance } from '../src/engine/evidence.ts'
import { cleared, type Project, type Evaluation, type Scope, type Ref } from '../src/engine/model.ts'
import { fuse } from '../src/engine/analysis/results.ts'
import { challenge, verifyReview } from '../src/engine/review.ts'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const seed = Number(process.argv[2] || 401)
const probes = battery(seed)
const started = performance.now()
const dense = await encoder()
const generator = await t5()
const k = 5
const prompts: Record<string, unknown>[] = []
const cache = new Map<string, Float32Array>()
const dot = async (e: Evaluation, q: string) => {
  const { ids, phrases } = candidates(e, q)
  const newTexts = [...new Set([q, ...phrases].filter((s) => !cache.has(s)))]
  ;(await dense.encode(newTexts)).forEach((vector, i) => cache.set(newTexts[i], vector))
  const query = cache.get(q)!
  return ids
    .map((id, i) => ({ id, score: cosine(cache.get(phrases[i])!, query) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
function unversioned(p: Project, scope?: Scope): Evaluation {
  // Keep original source IDs and line numbers. Separate passages so neither
  // conflicts nor supersession are already resolved by a graph in the baseline.
  const docs = scope ? evaluate(p, scope).available : p.docs
  return evaluate(
    {
      docs: docs.map((d) => ({
        ...d,
        replaces: '',
        entries: d.entries.map((x) => ({ ...x, prose: true })),
      })),
      rules: [],
    },
    cleared(),
  )
}
const select = (e: Evaluation, hits: { id: string }[]) => {
  const found = new Map<string, Ref>()
  for (const h of hits) {
    for (const r of provenance(e, h.id)) found.set(refKey(r), r)
    if (found.size >= k) break
  }
  return [...found.values()].slice(0, k)
}
function scoreRank(probe: Probe, refs: Ref[]) {
  if (!probe.gold.length) return
  return relevance(new Set(probe.gold), refs.map(refKey), k)
}
const ctx = (e: Evaluation, refs: Ref[]) =>
  refs
    .map(({ doc, index }, i) => {
      const d = e.byId.get(doc)!,
        x = d.entries[index]
      return (
        '[' +
        (i + 1) +
        '] ' +
        d.title +
        ' (valid ' +
        d.valid +
        ', known ' +
        d.known +
        '). ' +
        x.label +
        ': ' +
        x.value +
        ' ' +
        (x.unit || '')
      )
    })
    .join('\n')
async function generate(p: Probe, e: Evaluation, refs: Ref[]) {
  const { valid, known, excluded, recorded } = p.scope
  const lens =
    'Valid ' +
    valid +
    ', known ' +
    known +
    (recorded ? ', received by ' + recorded : '') +
    (excluded.length ? ', exclude ' + excluded.map((x) => e.byId.get(x)?.title).join('; ') : '')
  const input =
    'Answer from these records only. Return a single number (not a sentence) or unknown if not available, conflict if disputed. Growth is a percentage.\n' +
    lens +
    '\nQuestion: ' +
    p.question +
    '\nRecords:\n' +
    ctx(e, refs) +
    '\nAnswer:'
  const start = performance.now()
  const a = await generator.generate(input)
  return { ...a, correct: agrees(p, a.text), ms: performance.now() - start }
}
async function one(p: Probe) {
  const e = unversioned(p.project),
    active = evaluate(p.project, p.scope),
    restricted = unversioned(p.project, p.scope)
  for (const g of p.gold)
    assert.ok(
      [...active.nodes.values()].some((n) => n.refs.some((r) => refKey(r) === g)),
      p.id + ' invalid gold: ' + g,
    )
  const sparse = retrieve(e, p.question, index(e))
  const terms = sparse
    .filter((x) => x.lexical > 0)
    .sort((a, b) => b.lexical - a.lexical || a.id.localeCompare(b.id))
  const v = await dot(e, p.question)
  const vscoped = await dot(restricted, p.question)
  const sv = await dot(active, p.question)
  const topVector = select(e, v)
  const graphHits = fuse(active, retrieve(active, p.question), sv)
  const graph = select(active, graphHits)
  const instruction =
    'Use only the supplied records. Respect disclosure dates, effective dates, corrections, exclusions and the requested period. Report one numeric answer in base units without a currency symbol. For growth, use (end/start - 1) * 100, rounded to four decimal places. For an unresolved disagreement return conflict. If the evidence is insufficient, return unknown. Answer only, no explanation.'
  const envelope =
    'Valid on ' +
    p.scope.valid +
    '; known by ' +
    p.scope.known +
    '; recorded through ' +
    (p.scope.recorded || 'today') +
    '; excluded: ' +
    (p.scope.excluded.map((x) => e.byId.get(x)?.title).join(', ') || 'none')
  for (const [method, refs] of [
    ['vector', topVector],
    ['graphTime', graph],
  ] as const) {
    const passages = refs.map(({ doc, index }) => {
      const d = e.byId.get(doc)!,
        x = d.entries[index]
      return (
        d.title +
        ' (effective ' +
        d.valid +
        ', known ' +
        d.known +
        (d.ingested ? ', recorded ' + d.ingested.slice(0, 10) : '') +
        (d.replaces ? ', replaces ' + e.byId.get(d.replaces)?.title : '') +
        '): ' +
        x.label +
        ' = ' +
        x.value +
        ' ' +
        (x.unit || '')
      )
    })
    prompts.push({
      id: p.id,
      method,
      instruction,
      request: [envelope, 'Records:', ...passages, 'Question: ' + p.question].join('\n'),
    })
  }
  const rag = await generate(p, e, topVector)
  const withMemory = await generate(p, active, graph)
  const cpuBefore = process.cpuUsage()
  const t = performance.now()
  const run = investigate(p.project, p.scope, p.question, undefined, sv)
  const records = (['chronology', 'withdrawal'] as const).map((kind) => {
    const brief = { kind, project: p.project, run }
    const response = challenge(brief)
    return { brief, response, ok: verifyReview(brief, response) }
  })
  const wall = performance.now() - t
  const cpu = process.cpuUsage(cpuBefore)
  // Deliberately corrupt messages only after the service clock stops.
  const reviews = records.map(({ brief, response, ok }) => ({
    ok,
    trials: response.trials,
    changed: !!response.scenario,
    rejected: !verifyReview(brief, { ...response, changed: [randomUUID()] }),
  }))
  const toolCalls = run.steps.length + 2 * reviews.length
  const r = score(p, run)
  const rank = {
    lexical: scoreRank(p, select(e, terms)),
    vector: scoreRank(p, topVector),
    hybrid: scoreRank(p, select(e, fuse(e, sparse, v))),
    hybridScoped: scoreRank(
      p,
      select(restricted, fuse(restricted, retrieve(restricted, p.question), vscoped)),
    ),
    graphTime: scoreRank(p, graph),
    investigated: scoreRank(p, run.cited),
  }
  return {
    id: p.id,
    pair: p.pair,
    question: p.question,
    domain: p.domain,
    kind: p.kind,
    gold: p.gold.length,
    rank,
    rag,
    withMemory,
    expected: p.expected,
    run: {
      ...r,
      answer: run.answer,
      status: run.status,
      wall,
      cpuMs: (cpu.user + cpu.system) / 1e3,
      toolCalls,
      stages: run.steps.length,
      steps: run.steps.map((s) => s.actor),
      reviews,
      trials: reviews.reduce((a, b) => a + b.trials, 0),
    },
    rawOutOfScope: topVector.filter((x) => active.state.get(x.doc) !== 'Available').length,
  }
}
type Scored = Awaited<ReturnType<typeof one>>
const scores: Scored[] = []
for (const row of probes) {
  scores.push(await one(row))
  if (scores.length % 10 === 0) console.error(scores.length, 'of', probes.length)
}
await dense.close()
await generator.close()
const systems = ['lexical', 'vector', 'hybrid', 'hybridScoped', 'graphTime', 'investigated'] as const
const checks = scores.flatMap((s) => s.run.reviews)
const missing = scores.filter((s) => s.expected === 'unknown')
const answered = scores.filter((s) => s.run.assertion)
const amount = scores.filter((s) => typeof s.expected === 'number')
const pairs = probes.filter((p) => p.variant === 0).map((p) => scores.filter((s) => s.pair === p.pair))
const successes = scores.filter((s) => s.run.complete && s.run.reviews.every((r) => r.ok))
const amounts = amount.filter((s) => s.run.right)
const financial = amount.filter((s) => s.domain === 'public' && s.kind === 'growth')
const statements = answered.length
const unsupported = answered.filter((s) => s.run.unsupported).length
const references = scores.filter((s) => s.gold).reduce((z, s) => z + s.run.total, 0)
const targets = scores.reduce((z, s) => z + s.gold, 0)
const matched = scores.reduce((z, s) => z + s.run.matched, 0)
function genMeasures(type: 'rag' | 'withMemory') {
  return {
    correct: scores.filter((s) => s[type].correct).length,
    correctAmounts: amount.filter((s) => s[type].correct).length,
    correctlyUnavailable: missing.filter((s) => s[type].correct).length,
    tokensIn: scores.reduce((n, s) => n + s[type].input, 0),
    tokensOut: scores.reduce((n, s) => n + s[type].output, 0),
    truncations: scores.filter((s) => s[type].truncated).length,
    generationMs: distribution(scores.map((s) => s[type].ms)),
  }
}
const result = {
  seed,
  k,
  probes: scores.length,
  public: scores.filter((s) => s.domain === 'public').length,
  synthetic: scores.filter((s) => s.domain === 'synthetic').length,
  rankable: scores.filter((s) => s.gold > 0).length,
  methods: Object.fromEntries(
    systems.map((key) => [key, mean(scores.flatMap((s) => (s.rank[key] ? [s.rank[key]!] : [])))]),
  ),
  generated: { vectorRAG: genMeasures('rag'), graphTimeRAG: genMeasures('withMemory') },
  rawRagOutOfScope: scores.reduce((n, s) => n + s.rawOutOfScope, 0),
  amounts: { total: amount.length, correct: amounts.length },
  financialGrowth: { total: financial.length, correct: financial.filter((s) => s.run.right).length },
  agent: {
    correct: scores.filter((s) => s.run.right).length,
    complete: successes.length,
    targetAssertions: statements,
    unsupported,
    unsupportedRate: round(unsupported / statements),
    unavailable: missing.length,
    abstentions: missing.filter((s) => s.run.right).length,
    pairs: pairs.length,
    pairsBothRight: pairs.filter((pair) => pair.every((s) => s.run.right)).length,
    matched,
    references,
    targets,
    precision: round(matched / references),
    coverage: round(matched / targets),
    leaks: scores.reduce((n, s) => n + s.run.leaks, 0),
    checks: checks.length,
    verified: checks.filter((c) => c.ok).length,
    rejectedTampering: checks.filter((c) => c.rejected).length,
    challenges: checks.filter((c) => c.changed).length,
    perRunStages: distribution(scores.map((s) => s.run.stages)),
    challengeTrials: distribution(scores.map((s) => s.run.trials)),
    unit: 'One tool call = an instrumented planner stage, review or review verification. Nested replays counted as part of that call. Excludes external retrieval setup, model baselines and deliberate tampering.',
    toolCalls: distribution(scores.map((s) => s.run.toolCalls)),
    processCPUMsWithChecks: distribution(scores.map((s) => s.run.cpuMs)),
    symbolicWithChecksMs: distribution(scores.map((s) => s.run.wall)),
  },
  runtime: {
    ...environment(),
    elapsedSeconds: round((performance.now() - started) / 1000),
    remoteModelCalls: 0,
    externalApiFeesUSD: 0,
    peakRSSBytes: process.resourceUsage().maxRSS * 1024,
  },
  scores,
}
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(prompts), { mode: 0o600 })
console.log(JSON.stringify(result, null, 2))
