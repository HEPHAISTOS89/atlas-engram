// Fresh deterministic dossiers. The oracle is the construction, not the
// parser. None of the IDs, amounts, paths or answer keys reach production.
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { makeProject, cleared, entryKey } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { investigate } from '../src/engine/investigate.ts'
import { auditOwnership } from '../src/engine/analysis/owner-audit.ts'
import { rerank } from '../src/engine/analysis/rerank.ts'
const seed = process.argv[2] || 'dossier-022'
const hash = (s: string) =>
  createHash('sha256')
    .update(seed + '/' + s)
    .digest('hex')
const doc = (text: string, id: string) => ({
  title: 'Registry ' + id,
  text,
  known: '2025-02-02',
  valid: '2024-12-31',
})
const legacy = { ...cleared(), known: '2025-03-01', valid: '2025-03-01' }
const edge = [
  (x: string, y: string) => x + ' is a wholly-owned subsidiary of ' + y + '.',
  (x: string, y: string) => x + ' is wholly owned by ' + y + '.',
  (x: string, y: string) => y + ' is the parent company of ' + x + '.',
  (x: string, y: string) => y + ' owns 100% of ' + x + '.',
  (x: string, y: string) => x + ' is a subsidiary of ' + y + '.',
]
const trading = [
  (x: string, y: string) => x + ' is a trading name of ' + y + '.',
  (x: string, y: string) => x + ' is an alias of ' + y + '.',
  (x: string, y: string) => y + ' trades as ' + x + '.',
  (x: string, y: string) => y + ' is also known as ' + x + '.',
]
const checks: Record<string, { n: number; passed: number }> = {}
const failures: object[] = []
function measure(kind: string, ok: boolean, caseID: number) {
  const g = (checks[kind] ??= { n: 0, passed: 0 })
  g.n++
  if (ok) g.passed++
  else failures.push({ kind, caseID })
}
const latencies: number[] = [],
  calls: number[] = []
for (let i = 0; i < 70; i++) {
  const depth = (i % 14) + 1
  const name = (j: number) => 'Port ' + hash(i + '/' + j).slice(0, 9)
  const alias = name(-1),
    head = name(depth),
    year = 2024 - (i % 10)
  const metric = ['Revenue', 'Net income', 'Operating income'][i % 3]
  const currency = ['CAD', 'USD', 'EUR', 'GBP'][i % 4],
    power = [3, 6, 9][Math.floor(i / 3) % 3],
    scale = ({ 3: 'thousands', 6: 'millions', 9: 'billions' } as Record<number, string>)[power]
  const n = (1 + (parseInt(hash(String(i)).slice(0, 4), 16) % 9000)) * (i % 3 === 1 ? -1 : 1)
  const amount = currency + ' ' + (n * 10 ** power).toLocaleString('en-US')
  const body = [
    doc(trading[i % 4](alias, name(0)), 'alias'),
    ...Array.from({ length: depth }, (_, j) =>
      doc(edge[(i + j) % edge.length](name(j), name(j + 1)), String(j)),
    ),
    doc(head + (i % 2 ? ' is the ultimate parent company.' : ' has no parent company.'), 'terminal'),
    {
      ...doc(
        'Metric,' +
          year +
          ',' +
          (year - 1) +
          '\n' +
          metric +
          ',' +
          (n < 0 ? '(' + -n + ')' : n) +
          ',114\nOther,5,3',
        'book',
      ),
      title: head + ' · Statements',
      format: 'CSV',
      unit: currency + ' ' + scale,
      entity: head,
    },
  ]
  const distractors = [
    doc(alias + ' may be sold to River Capital subject to approval.', 'tentative'),
    doc(name(0) + ' is a subsidiary of Old Owner.', 'stale'),
    doc(head + ' is a subsidiary of New Group.', 'later'),
    {
      ...body.at(-1)!,
      title: 'Other issuer',
      entity: head + ' East',
      text: 'Metric,' + year + ',' + (year - 1) + '\n' + metric + ',880,410',
    },
    doc(name(0) + ' is not a subsidiary of Other Owner.', 'unrelated denial'),
  ]
  const records = [...body, ...distractors]
    .map((s) =>
      s.title === 'Registry later'
        ? { ...s, known: '2025-03-02' }
        : s.title === 'Registry stale'
          ? { ...s, until: '2025-02-01' }
          : s,
    )
    .sort((a, b) => hash(i + a.title).localeCompare(hash(i + b.title)))
  const p = makeProject('generated', 'Generated')
  p.docs = parseCollection(JSON.stringify({ sources: records }))
  const question =
    ['What was the FY', 'Find the ', 'Show FY', 'What is the FY'][i % 4] +
    year +
    ' ' +
    metric.toLowerCase() +
    ' of the ultimate parent of ' +
    alias +
    '?'
  const observed = investigate(p, legacy, question)
  const expected = head + ' · ' + metric + ' · FY' + year + ': ' + amount
  measure('amountAndEntity', observed.status === 'Derived' && observed.answer === expected, i)
  measure(
    'allAndOnlyExpectedCitations',
    observed.cited.length === body.length &&
      body.every((s) => observed.cited.some((r) => p.docs.find((d) => d.id === r.doc)?.title === s.title)),
    i,
  )
  measure(
    'adaptiveLookupCount',
    observed.steps.filter((s) => s.actor === 'Registry lookup').length === depth + 2,
    i,
  )
  const direct = investigate(p, legacy, 'Who is the immediate parent company of ' + alias + '?')
  measure(
    'directStopsAtFirstParent',
    direct.status === 'Derived' &&
      direct.answer === name(1) + ' is the direct parent of ' + alias + '.' &&
      direct.cited.length === 2,
    i,
  )
  for (const d of body) {
    const id = p.docs.find((x) => x.title === d.title)!.id
    const r = investigate(p, { ...legacy, excluded: [id] }, question)
    measure(
      'removeEachRequiredSource',
      r.status === 'Unknown' && !r.cited.length && !r.answer.includes(amount),
      i,
    )
  }
  const dispute = investigate(p, { ...legacy, known: '2025-03-02' }, question)
  measure('lateConflictingParent', dispute.status === 'Conflict' && !dispute.answer.includes(amount), i)
  const q = { entity: alias, direct: false, metric, year }
  const e = evaluate(p, legacy)
  for (const field of ['unit', 'path', 'answer', 'locator', 'duplicate', 'year'] as const) {
    const copy = structuredClone(observed)
    if (copy.status !== 'Derived') {
      measure('rejectedMutation', false, i)
      continue
    }
    const seq = copy.report!
    if (field === 'unit') seq.at(-1)!.body = 'AUD ' + amount.slice(4)
    if (field === 'path') seq[1].body = name(1) + ' → ' + name(0)
    if (field === 'answer') copy.answer = copy.answer.replace(head, head + ' East')
    if (field === 'locator') seq.at(-1)!.refs[0].index = 1
    if (field === 'duplicate') copy.cited[1] = copy.cited[0]
    if (field === 'year') seq.at(-1)!.title = metric + ' · FY' + (year - 1)
    measure('rejectedMutation', !auditOwnership(e, q, copy), i)
  }
  latencies.push(observed.elapsed)
  calls.push(observed.steps.length)
}
for (let k = 0; k < 24; k++) {
  const p = makeProject('long', 'Long')
  const query = 'Material ' + hash(String(k)).slice(0, 7)
  const winner = 400 + k
  const sentence =
    'The committee reviewed the draft minutes for circulation to all departments on receipt of '
  p.docs = parseCollection(
    JSON.stringify({
      sources: [
        doc(
          Array.from(
            { length: 460 },
            (_, j) => sentence + (j === winner ? query : 'other business ' + j) + '.',
          ).join('\n'),
          'entries',
        ),
      ],
    }),
  )
  const e = evaluate(p, legacy)
  const forcedWindow = Array.from({ length: 128 }, (_, j) => ({
    id: entryKey(p.docs[0], j),
    score: 0.03,
    lexical: 0.03,
    concept: 0,
    link: 0,
  }))
  const recovered = rerank(e, query, forcedWindow)
  const integrated = investigate(p, legacy, query)
  measure(
    'outsideWindow',
    recovered[0]?.id === entryKey(p.docs[0], winner) && integrated.results[0]?.id === recovered[0]?.id,
    k,
  )
}
latencies.sort((a, b) => a - b)
const out = {
  seed,
  synthetic: true,
  scope:
    '70 shuffled, dated filings sets. 1-14 parent edges plus alias, explicit terminal and annual account; five distractors per case. 24 independent long-document retrieval probes. No LLM or external service.',
  checks,
  traceLength: [Math.min(...calls), Math.max(...calls)],
  singleQueryMs: { median: latencies[34], p95: latencies[66], max: latencies[69] },
  failures,
}
console.log(JSON.stringify(out, null, 2))
assert.ok(!failures.length, 'Investigation checks failed.')
