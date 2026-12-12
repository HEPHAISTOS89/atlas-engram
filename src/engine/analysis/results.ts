import { provenance, present } from '../evidence.ts'
import type { Evaluation, Finding, Hit, Ref, Run, Statement } from '../model.ts'
import { unique } from '../model.ts'
export type Draft = Pick<Run, 'status' | 'selected' | 'answer' | 'formula'> & { report: Statement[] }
export type Stage = <T>(actor: string, job: () => T, describe: (v: T) => string) => T
export type EmbeddingHit = { id: string; score: number }

export function fuse(e: Evaluation, raw: Hit[], neural: EmbeddingHit[]) {
  if (!neural.length) return raw
  const candidates = new Map(raw.map((h) => [h.id, h]))
  const used = new Set<string>()
  for (const { id, score } of neural) {
    if (!Number.isFinite(score) || score <= 0 || score > 1.001 || used.has(id)) continue
    used.add(id)
    const n = e.nodes.get(id)
    if (!n?.refs.length) continue
    const previous = candidates.get(id)
    if (!previous && score < 0.4) continue
    const h = previous || { id, score: 0, lexical: 0, concept: 0, link: 0 }
    candidates.set(id, { ...h, neural: score, score: h.score + 0.38 * score })
  }
  return [...candidates.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

const tag = (r: Ref) => r.doc + '\u0000' + r.index
function distinct(refs: Ref[]) {
  return [...new Map(refs.map((r) => [tag(r), r])).values()]
}
export function line(kind: Statement['kind'], title: string, body: string, refs: Ref[] = []): Statement {
  return { kind, title, body, refs: distinct(refs) }
}
export const unavailable = (answer: string): Draft => ({
  status: 'Unknown',
  answer,
  selected: [],
  report: [],
})
export const trace = (e: Evaluation, ids: string[]) =>
  distinct(unique(ids).flatMap((id) => provenance(e, id)))
export function conflicts(e: Evaluation, items: Finding[]) {
  return items.slice(0, 8).map((n) => {
    const values = unique(
      n.refs.map((r) => {
        const x = e.byId.get(r.doc)!.entries[r.index]
        return present(x)
      }),
    )
    return line(
      'conflict',
      n.label,
      values.length > 1
        ? values.slice(0, 5).join(' vs. ') + '. Resolve the disagreement before using this field.'
        : n.reason,
      n.refs,
    )
  })
}

// Audit on the actual filtered evaluation, not on search snippets. Every report
// line must cite the support tree of selected graph IDs. No partial citation
// lists for certified outputs: narrow an oversized question instead.
export function verify(e: Evaluation, d: Draft) {
  const selected = unique(d.selected)
  const ancestry = trace(e, selected)
  const referenced = distinct(d.report.flatMap((s) => s.refs))
  const certified = d.status === 'Derived' || d.status === 'Reported' || d.status === 'Conflict'
  const refs = distinct([...referenced, ...ancestry])
  const allowed = new Set(ancestry.map(tag))
  const missing = refs.some(
    (r) =>
      !allowed.has(tag(r)) ||
      e.state.get(r.doc) !== 'Available' ||
      !e.byId.get(r.doc)?.entries[r.index]?.quote.trim(),
  )
  const incomplete = d.report.some((s) => s.kind !== 'gap' && !s.refs.length)
  if (missing || incomplete || (certified && !refs.length))
    return {
      ...unavailable('The source check failed. No answer can be certified in this view.'),
      cited: [],
    }
  if (refs.length > 40)
    return {
      ...unavailable(
        'This answer would require more than 40 citations. Narrow the period or name fewer entities.',
      ),
      cited: [],
    }
  const changed = selected.some((id) => e.nodes.get(id)?.hypothetical)
  if (changed && e.scope.intervention) {
    const n = e.nodes.get(e.scope.intervention.field)
    if (n?.hypothetical) {
      const context = line('inference', 'Simulated input', n.label + ' · ' + n.reason, n.refs)
      const report = [
        context,
        ...d.report.map((s) => (s.kind === 'fact' ? { ...s, kind: 'inference' as const } : s)),
      ]
      return {
        ...d,
        answer: 'Simulated · ' + d.answer,
        status: d.status === 'Reported' ? ('Derived' as const) : d.status,
        selected,
        report,
        cited: refs,
      }
    }
  }
  return { ...d, selected, cited: refs }
}
