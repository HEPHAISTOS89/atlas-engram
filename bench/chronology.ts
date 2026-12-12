// Synthetic factorial experiment with an independent calendar oracle. Dates
// and corrections are written down here; the oracle never calls visibility,
// evaluate, affected, signature, or the planner to decide what is true.
import { makeProject, cleared, frame, key, rewind, type Source, type Project } from '../src/engine/model.ts'
import { parseText, asSource } from '../src/engine/ingest.ts'
import { evaluate, affected } from '../src/engine/evidence.ts'
import { investigate, runState } from '../src/engine/investigate.ts'
import { environment, round } from './metrics.ts'

const day = (m: number) => '2025-' + String(m).padStart(2, '0') + '-01'
const ref = (i: number) => 'd:notice-' + i
function synthetic(
  i: number,
  label: string,
  amount: number,
  usable: number,
  published: number,
  received: number,
  replaces = 0,
): Source {
  const entry = parseText(label + ': ' + amount + ' USD')
  return {
    ...asSource(
      entry,
      {
        title: 'Release ' + i,
        known: day(published),
        valid: day(usable),
        owners: '',
        until: '',
        replaces: replaces ? ref(replaces) : '',
      },
      ref(i),
    ),
    origin: 'Synthetic',
    ingested: day(received) + 'T07:00:00.000Z',
  }
}
const root = 'r:net',
  topic = 'Ledger balance'
const program: Project = {
  ...makeProject('ledger', 'Ledger'),
  docs: [
    synthetic(1, 'Dispatch', 11711, 1, 2, 3),
    synthetic(2, 'Rebate', 3150, 2, 2, 2),
    synthetic(3, 'Dispatch', 12519, 1, 5, 6, 1),
    synthetic(4, 'Dispatch', 13157, 8, 7, 7, 3),
    synthetic(5, 'Dispatch', 11251, 8, 9, 10),
    synthetic(6, 'Dispatch', 13157, 8, 11, 12, 5),
  ],
  rules: [{ id: root, label: topic, op: 'difference', inputs: [key('Dispatch'), key('Rebate')] }],
}
const prices = [0, 11711, 3150, 12519, 13157, 11251, 13157]
const counts = {
  cutoffs: 0,
  correctAvailability: 0,
  correctResult: 0,
  correctQuery: 0,
  correctCitationSets: 0,
  eligibleFuture: 0,
  futureCited: 0,
  futureInResult: 0,
  staleExpected: 0,
  staleDetected: 0,
  staleFalsePositive: 0,
  conflicts: 0,
  detectedConflicts: 0,
  falseConflicts: 0,
  assessedTransitions: 0,
  shouldInvalidate: 0,
  invalidated: 0,
  missedInvalidations: 0,
  unnecessaryInvalidations: 0,
  postCutIncorrect: 0,
  expectedImpact: 0,
  affected: 0,
  falseImpacts: 0,
  missedImpacts: 0,
  retentionChecks: 0,
  historicalExact: 0,
}
const issues: string[] = []
const start = performance.now()
for (let v = 1; v <= 12; v++)
  for (let k = 1; k <= 12; k++)
    for (let a = 1; a <= 12; a++) {
      // The third version is announced in July and takes effect in August.
      // A separate source disputes it in September but enters our records
      // only in October, then agrees in a December correction.
      const dispatch = k < 2 || a < 3 ? 0 : v >= 8 && k >= 7 && a >= 7 ? 4 : k >= 5 && a >= 6 ? 3 : 1
      const rebate = v >= 2 && k >= 2 && a >= 2 ? 2 : 0
      const second = v < 8 || k < 9 || a < 10 ? 0 : k >= 11 && a >= 12 ? 6 : 5
      const expected = [dispatch, rebate, second].filter(Boolean).sort()
      const ids = expected.map(ref).join()
      const result =
        dispatch && rebate ? (second === 5 ? 'Conflict' : prices[dispatch] - prices[2]) : 'Unknown'
      const supplied = [1, 2, 3, 4, 5, 6].filter((n) =>
        [
          [0, 0, 0],
          [1, 2, 3],
          [2, 2, 2],
          [1, 5, 6],
          [8, 7, 7],
          [8, 9, 10],
          [8, 11, 12],
        ][n].every((t, j) => t <= [v, k, a][j]),
      )
      const scope = { ...cleared(), known: day(k), valid: day(v), recorded: day(a) }
      const e = evaluate(program, scope),
        n = e.nodes.get(root)!
      const r = investigate(program, scope, topic)
      counts.cutoffs++
      if (
        e.available
          .map((x) => x.id)
          .sort()
          .join() === ids
      )
        counts.correctAvailability++
      if ((n.value ?? n.status) === result) counts.correctResult++
      const answered =
        typeof result === 'number'
          ? r.status === 'Derived' && r.answer.endsWith('$' + result.toLocaleString('en-US'))
          : r.status === result
      if (answered) counts.correctQuery++
      else if (issues.length < 10) issues.push([v, k, a, result, r.answer].join(' / '))
      const seen = r.cited.map((c) => c.doc)
      if ([...new Set(seen)].sort().join() === ids) counts.correctCitationSets++
      if (result === 'Conflict') {
        counts.conflicts++
        if (r.status === 'Conflict') counts.detectedConflicts++
      } else if (r.status === 'Conflict') counts.falseConflicts++
      for (let i = 1; i <= 6; i++) {
        const stale = supplied.includes(i) && !expected.includes(i)
        const got = e.state.get(ref(i)) === 'Superseded'
        if (stale) {
          counts.staleExpected++
          if (got) counts.staleDetected++
        } else if (got) counts.staleFalsePositive++
        if (!supplied.includes(i)) {
          counts.eligibleFuture++
          if (seen.includes(ref(i))) counts.futureCited++
          if (
            prices[i] !== prices[2] &&
            !expected.some((j) => prices[j] === prices[i]) &&
            r.answer.includes(prices[i].toLocaleString('en-US'))
          )
            counts.futureInResult++
        }
      }
      // Every possible single-source withdrawal. A dispute has precedence
      // over missing fields: the observed disagreement still exists when
      // an unrelated input is missing. Separate support loss from result change.
      for (let excluded = 1; excluded <= 6; excluded++) {
        const after = evaluate(program, { ...scope, excluded: [ref(excluded)] })
        const expectedChange = expected.includes(excluded)
        const remaining = expected.filter((i) => i !== excluded)
        const readings = new Set(remaining.filter((i) => i !== 2).map((i) => prices[i]))
        const next =
          readings.size > 1
            ? 'Conflict'
            : readings.size === 1 && remaining.includes(2)
              ? [...readings][0] - prices[2]
              : 'Unknown'
        const expectedImpact = next !== result
        const changed = runState(after, r) === 'Invalidated'
        counts.assessedTransitions++
        if (expectedChange) counts.shouldInvalidate++
        if (changed) counts.invalidated++
        if (!changed && expectedChange) counts.missedInvalidations++
        if (changed && !expectedChange) counts.unnecessaryInvalidations++
        const impact = affected(e, after).some((x) => x.id === root)
        if (expectedImpact) counts.expectedImpact++
        if (impact) counts.affected++
        if (!impact && expectedImpact) counts.missedImpacts++
        if (impact && !expectedImpact) counts.falseImpacts++
        const balance = after.nodes.get(root)!
        if ((balance.value ?? balance.status) !== next) counts.postCutIncorrect++
      }
      const initial = { ...program, docs: program.docs.slice(0, 2) }
      const receipt = frame(initial, scope)
      const saved = investigate(initial, scope, topic)
      const restored = investigate(rewind(program, receipt), scope, topic)
      counts.retentionChecks++
      if (
        saved.answer === restored.answer &&
        saved.status === restored.status &&
        saved.signature === restored.signature &&
        JSON.stringify(saved.cited) === JSON.stringify(restored.cited)
      )
        counts.historicalExact++
    }
console.log(
  JSON.stringify(
    {
      runtime: environment(),
      elapsedMs: round(performance.now() - start),
      counts,
      issues,
      method:
        'Six synthetic records. All combinations of twelve monthly effective, disclosure and recorded dates, including dates implying an empty view. Staleness means a previously eligible source superseded by a revision. Invalidated means support identity, status or value changed. Impact counts status/value only. Check all six withdrawals per cutoff. An existing disagreement has precedence over missing operands. No statistical independence assumed.',
    },
    null,
    2,
  ),
)
