import {
  validDate,
  today,
  entryKey,
  unique,
  type Project,
  type Evaluation,
  type Scope,
  type Finding,
} from '../model.ts'
import { evaluate, provenance, present } from '../evidence.ts'
import { relations } from '../relations.ts'
import { line, unavailable, trace, type Draft, type Stage } from './results.ts'
import { phrase } from './catalog.ts'

// Relative periods belong to the calculator. A fully qualified as-of clause
// instead restricts source visibility *before* any index or embedding request.
export function temporalQuestion(scope: Scope, question: string) {
  const prefix = /^\s*(as of|known by|valid on|recorded by)\s+(\d{4}-\d\d-\d\d)[,:;]?\s+(.+?)\s*$/i.exec(
    question,
  )
  const suffix = /^(.+?)\s+(as of|known by|valid on|recorded by)\s+(\d{4}-\d\d-\d\d)[?.!]?\s*$/i.exec(
    question,
  )
  if (!prefix && !suffix) return { scope, text: question }
  const [, mode, date, text] = prefix || ['', suffix![2], suffix![3], suffix![1]]
  const key = mode.toLowerCase()
  if (!validDate(date)) throw Error('This investigation needs a valid YYYY-MM-DD date.')
  const next = { ...scope }
  const restrict = (a: string | undefined) => (a && a < date ? a : date > today() ? today() : date)
  if (key === 'known by' || key === 'as of') next.known = restrict(next.known)
  if (key === 'valid on' || key === 'as of') next.valid = restrict(next.valid)
  if (key === 'recorded by') next.recorded = restrict(next.recorded)
  return { scope: next, text, requested: mode + ' ' + date }
}

// Reverse topological expansion brings in witnesses even when their text does
// not contain any of the original question terms. The budget is explicit.
export function follow(e: Evaluation, start: string[], up = true, budget = 256) {
  const pending = unique(start).map((id) => ({ id, path: [id] }))
  const visited = new Set(start)
  const paths = new Map<string, string[]>()
  let deepest = 0,
    exhausted = false
  for (let i = 0; i < pending.length; i++) {
    const { id, path } = pending[i],
      n = e.nodes.get(id)
    if (!n) continue
    paths.set(id, path)
    deepest = Math.max(deepest, path.length - 1)
    const next = up ? n.rule?.inputs : e.downstream.get(id)
    for (const dest of next || [])
      if (!visited.has(dest)) {
        if (visited.size >= budget) {
          exhausted = true
          break
        }
        visited.add(dest)
        pending.push({ id: dest, path: [...path, dest] })
      }
  }
  return { paths, deepest, exhausted }
}
const who =
  /^(?:who (?:owns|holds|maintains|has|can verify)|(?:which|what) (?:people|teams?|custodians?) (?:own|hold|support|manage)) (?:the )?(?:evidence (?:for|behind) )?(.+?)$/i
const why =
  /^(?:what (?:supports|underpins)|why is|what (?:evidence|sources?|records?) (?:support|supports|explain|explains)|(?:trace|explain)(?: the evidence for)?) (.+?)$/i
const effect =
  /^(?:what|which (?:programs|projects|decisions|conclusions)) (?:breaks?|fail|would break|would fail|are at risk) (?:if |when )?(.+?) (?:leaves?|departs?|is absent|is removed)$/i
const reduced = (text: string) =>
  phrase(text)
    .replace(/^(?:the|our) /, '')
    .replace(/ (?:result|decision|ready)$/, '')
export function dependencyInquiry(
  p: Project,
  e: Evaluation,
  query: string,
  stage: Stage,
): Draft | undefined {
  const text = query.trim().replace(/[.?!]+$/, '')
  const impact = effect.exec(text)
  if (impact) {
    const needle = reduced(impact[1])
    const people = stage(
      'Custody lookup',
      () => {
        const matching = [...relations(e).hubs.values()].filter(
          (h) => h.type === 'Custodian' && reduced(h.name) === needle,
        )
        const team = Object.entries(p.organization?.teams || {}).filter(([k]) => reduced(k) === needle)
        if (team.length + matching.length !== 1) return []
        return team.length ? team[0][1] : [matching[0].name]
      },
      (values) => values.length + ' named custodians resolved in this view.',
    )
    if (!people.length) return unavailable('No unambiguous person or team matched in this view.')
    const after = stage(
      'Departure hypothesis',
      () => evaluate(p, { ...e.scope, absent: unique([...e.scope.absent, ...people]) }),
      (x) => e.available.length - x.available.length + ' records lose all available custodians.',
    )
    const lost = e.available.filter((d) => after.state.get(d.id) === 'Staff loss')
    const search = stage(
      'Downstream traversal',
      () =>
        follow(
          e,
          lost.flatMap((d) => d.entries.map((_, i) => entryKey(d, i))),
          false,
        ),
      (s) => s.paths.size + ' dependents checked, up to ' + s.deepest + ' hops.',
    )
    if (search.exhausted) return unavailable('The dependency budget is exhausted. Select a smaller team.')
    const recs = [...search.paths].filter(
      ([id]) =>
        e.nodes.get(id)?.rule && e.nodes.get(id)?.value != null && after.nodes.get(id)?.value == null,
    )
    const roots = recs.filter(([id]) => !e.downstream.has(id))
    const display = (roots.length ? roots : recs).slice(0, 6)
    const report = display.map(([id, path]) => {
      const result = line(
        'inference',
        e.nodes.get(id)!.label,
        path.map((k) => e.nodes.get(k)!.label).join(' → ') + '. No remaining support in this scenario.',
        provenance(e, id),
      )
      return { ...result, root: id }
    })
    const answer =
      'Simulated departure · ' +
      lost.length +
      ' records and ' +
      recs.length +
      ' supported calculations lost. ' +
      (roots.length
        ? 'Affected endpoints: ' +
          display.map(([id]) => e.nodes.get(id)!.label).join('; ') +
          (roots.length > 6 ? ' (first six).' : '.')
        : 'No tracked endpoint lost.') +
      ' Custody only, not undocumented expertise.'
    if (!display.length)
      return {
        status: 'Matches',
        answer,
        selected: [],
        report: [
          line('gap', 'Scope', 'No previously supported calculation depends exclusively on those records.'),
        ],
      }
    return { status: 'Derived', answer, selected: display.map(([k]) => k), report }
  }
  const lookup = who.exec(text),
    explanation = why.exec(text)
  const subject = (lookup || explanation)?.[1]
  if (!subject) return
  const named = reduced(subject)
  const target = stage(
    'Dependency resolver',
    () => {
      const all = [...e.nodes.values()].filter((n) => !n.id.startsWith('t:'))
      const exact = all.filter((n) => phrase(n.label) === phrase(subject))
      const matches = exact.length ? exact : all.filter((n) => reduced(n.label) === named)
      return matches.length === 1 ? matches[0] : undefined
    },
    (n) => (n ? 'Resolved ' + n.label + '.' : 'No unique graph target.'),
  )
  if (!target)
    return lookup ? unavailable('Name one measure or calculated finding to trace its custody.') : undefined
  const reach = stage(
    'Upstream traversal',
    () => follow(e, [target.id]),
    (r) => r.paths.size + ' linked findings, ' + r.deepest + ' dependency hops.',
  )
  if (reach.exhausted) return unavailable('The path budget is exhausted. Narrow the question.')
  const leaves = [...reach.paths.keys()].map((id) => e.nodes.get(id)!).filter((n) => !n.rule)
  const docs = unique(leaves.flatMap((n) => n.sources))
  if (!docs.length) return unavailable('The underlying records are not available.')
  const describe = (n: Finding) => n.label + ': ' + present(n)
  const owners = stage(
    'Evidence join',
    () => {
      const assignments = new Map<string, string[]>()
      for (const hub of relations(e).hubs.values())
        if (hub.type === 'Custodian') {
          for (const id of hub.docs.keys())
            if (docs.includes(id)) assignments.set(id, [...(assignments.get(id) || []), hub.name])
        }
      return assignments
    },
    (v) => v.size + ' records with named custodians, ' + docs.length + ' total.',
  )
  const people = unique([...owners.values()].flat())
  const report = docs.map((id) => {
    const d = e.byId.get(id)!
    const linked = leaves.filter((n) => n.sources.includes(id))
    const paths = linked.map((n) =>
      reach.paths
        .get(n.id)!
        .map((k) => e.nodes.get(k)!.label)
        .toReversed()
        .join(' → '),
    )
    const detail = lookup
      ? 'Custody metadata: ' + (owners.get(id)?.join(', ') || 'Shared archive') + '.'
      : linked.map(describe).join('; ') + '.'
    return line(
      'inference',
      d.title,
      detail + ' ' + paths.join(' · '),
      trace(
        e,
        linked.map((n) => n.id),
      ).filter((r) => r.doc === id),
    )
  })
  if (lookup)
    return {
      status: people.length ? 'Derived' : 'Unknown',
      selected: [target.id],
      report,
      answer: people.length
        ? 'Named custodians for ' +
          target.label +
          ': ' +
          people.join(', ') +
          '. Based on access metadata, not authorship or expertise.'
        : 'No named custodian in this view.',
    }
  return {
    status: target.status,
    selected: [target.id],
    report,
    answer: describe(target) + '. ' + target.reason,
  }
}
