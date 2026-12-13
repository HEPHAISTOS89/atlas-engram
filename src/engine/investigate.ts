import { ownerRequest, ownership } from './analysis/ownership.ts'
import { auditOwnership } from './analysis/owner-audit.ts'
import { rerank } from './analysis/rerank.ts'
import { eventDate } from './analysis/eventDate.ts'
import { identityInquiry } from './analysis/identification.ts'
import { independent } from './analysis/audit.ts'
import { unavailable } from './analysis/results.ts'
import { dependencyInquiry, temporalQuestion } from './analysis/paths.ts'
import { evaluate } from './evidence.ts'
import { index, retrieve } from './search.ts'
import { frame, uid, unique } from './model.ts'
import type { Evaluation, Project, Run, Scope, Trace } from './model.ts'
import { plan } from './analysis/request.ts'
import { adapt, direct } from './analysis/route.ts'
import { fuse, verify, type EmbeddingHit, type Stage } from './analysis/results.ts'

export function signature(e: Evaluation, ids: string[]) {
  // Preserve support identity, not just a formatted or rounded value.
  return JSON.stringify(
    ids.map((id) => {
      const n = e.nodes.get(id)
      return n ? [n.status, n.value, n.unit, n.sources] : null
    }),
  )
}

export function sameExperiment(a: Scope, b: Scope) {
  return (
    (a.recorded || '') === (b.recorded || '') &&
    JSON.stringify(a.intervention || null) === JSON.stringify(b.intervention || null) &&
    JSON.stringify(a.handoffs || []) === JSON.stringify(b.handoffs || []) &&
    JSON.stringify(a.absent) === JSON.stringify(b.absent)
  )
}

export function runState(e: Evaluation, run: Run): 'Invalidated' | 'Different scope' | 'Current' {
  if (run.signature !== signature(e, run.selected)) return 'Invalidated'
  const a = run.scope,
    b = e.scope
  const today = new Date().toISOString().slice(0, 10)
  if (
    e.docs.length !== run.documents ||
    [...e.nodes.values()].filter((n) => n.rule).length !== run.formulas ||
    a.known !== (b.known || today) ||
    a.valid !== (b.valid || today) ||
    JSON.stringify(a.excluded) !== JSON.stringify(b.excluded) ||
    !sameExperiment(a, b)
  )
    return 'Different scope'
  return 'Current'
}

export function investigate(
  p: Project,
  scope: Scope,
  question: string,
  onStep?: (s: Trace) => void,
  neural: EmbeddingHit[] = [],
): Run {
  const started = performance.now(),
    steps: Trace[] = []
  const stage: Stage = (actor, job, describe) => {
    const start = performance.now(),
      value = job()
    const step = { actor, ms: performance.now() - start, detail: describe(value) }
    steps.push(step)
    onStep?.(step)
    return value
  }
  if (!question.trim() || question.length > 2000) throw Error('Enter a question of 1–2,000 characters.')
  const lens = temporalQuestion(scope, question)
  scope = lens.scope
  const q = lens.text
  if (lens.requested)
    stage(
      'Time constraint',
      () => scope,
      (s) =>
        lens.requested +
        ' · applied known ' +
        (s.known || 'today') +
        ', valid ' +
        (s.valid || 'today') +
        ', recorded ' +
        (s.recorded || 'all') +
        '. Existing restrictions preserved.',
    )
  const target = ownerRequest(q)
  const intent = stage(
    'Planner',
    () => plan(q),
    (v) =>
      target
        ? 'Resolve ' +
          target.entity +
          ' from dated disclosures. ' +
          (target.direct ? 'Stop at the first parent.' : 'Require an explicit group boundary.') +
          (target.metric ? ' Then read ' + target.metric + ' for FY' + target.year + '.' : '')
        : v.description,
  )
  const e = stage(
    'Archivist',
    () => evaluate(p, scope),
    (v) => v.available.length + ' of ' + v.docs.length + ' sources pass dates, revisions and access.',
  )
  const idx = stage(
    'Indexer',
    () => index(e),
    (v) => v.entries.length + ' records · ' + v.df.size + ' distinct terms.',
  )
  const hits = stage(
    'Retriever',
    () => rerank(e, q, fuse(e, retrieve(e, q, idx), neural)),
    (v) =>
      v.length +
      ' matches using BM25, passage reranking and dependency links.' +
      (neural.length
        ? ' Local embeddings contributed to ' +
          v.filter((h) => h.neural !== undefined).length +
          ' candidates.'
        : ''),
  )
  // Execution branches on observations: no label or formula match triggers
  // entity resolution and a new plan, not a guess from the highest hit.
  const resolved = target
    ? ownership(e, target, stage)
    : stage(
        'Calculator',
        () => direct(e, idx, hits, intent, q),
        (d) =>
          d?.formula ||
          (d ? 'Resolved a field in scope.' : 'No unique direct result. Try a dimensioned comparison.'),
      )
  const draft =
    resolved ||
    dependencyInquiry(p, e, q, stage) ||
    eventDate(e, q, stage) ||
    identityInquiry(e, q, stage) ||
    adapt(e, hits, intent, q, stage, idx)
  const proposal = stage(
    'Verifier',
    () => verify(e, draft),
    (v) =>
      v.cited.length +
      ' traceable excerpts across ' +
      unique(v.cited.map((r) => r.doc)).length +
      ' sources. Checked scope, not real-world truth.',
  )
  const crossCheck = stage(
    'Independent audit',
    () => independent(e, proposal),
    (v) =>
      v.ok
        ? v.visited +
          ' graph nodes checked · ' +
          v.arithmetic +
          ' calculations cross-checked. ' +
          v.originals.lines +
          '/' +
          proposal.cited.length +
          ' references located in stored text · ' +
          v.originals.cells +
          ' numeric cells reread' +
          (v.disclosures ? ' · ' + v.disclosures + ' figures checked in context' : '') +
          '. Not a source authenticity check.'
        : 'The calculated value, dependency path or citation did not reproduce. No certified answer.',
  )
  const chainOK =
    !target ||
    proposal.status !== 'Derived' ||
    stage(
      'Independent ownership audit',
      () => auditOwnership(e, target, proposal),
      (yes) =>
        yes
          ? 'Verified the path and answer against original statements.'
          : 'The submitted path or amount did not match its sources.',
    )
  const verified =
    chainOK && crossCheck.ok
      ? proposal
      : {
          ...unavailable(
            'An independent calculation or citation check failed. Inspect the source records.',
          ),
          cited: [],
        }
  return {
    id: uid(),
    at: new Date().toISOString(),
    ...frame(p, scope),
    question,
    ...verified,
    results: hits.slice(0, 8),
    candidates: hits.length,
    steps,
    signature: signature(e, verified.selected),
    elapsed: performance.now() - started,
  }
}
