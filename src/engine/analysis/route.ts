import { expand } from './links.ts'
import { normalize, unique, type Evaluation, type Hit, type Finding } from '../model.ts'
import { aligns, concepts, terms, retrieve, type index } from '../search.ts'
import { compute, operations, present } from '../evidence.ts'
import { catalog } from './catalog.ts'
import { compare } from './compare.ts'
import { explain } from './attribution.ts'
import { parseQuestion, type Plan } from './request.ts'
import { line, conflicts, trace, unavailable, type Draft, type Stage } from './results.ts'

function exact(e: Evaluation, hits: Hit[], q: string, includeRuleQuestion: boolean) {
  const normalized = normalize(q).replace(/[?.!]+$/, '')
  const nodes = hits.map((h) => e.nodes.get(h.id)!)
  const literal = nodes.filter(
    (n) => (n.rule || n.id.startsWith('f:')) && normalize(n.label) === normalized,
  )
  if (literal.length) return literal.length === 1 ? literal[0] : undefined
  if (includeRuleQuestion) {
    const authored = nodes.filter(
      (n) => n.rule?.question && normalize(n.rule.question).replace(/[?.!]+$/, '') === normalized,
    )
    if (authored.length) return authored.length === 1 ? authored[0] : undefined
  }
  // Do not match a saved yes/no rule by unordered vocabulary: interchanging
  // the compared fields changes the proposition. Re-plan instead.
  if (
    /\b(?:before|after|between|since|until|versus|vs|by|prior|earlier|as of|as at|known|forecast|future|not|without)\b/i.test(
      q,
    )
  )
    return
  const equivalence = (s: string) => concepts(terms(s)).join(' ')
  const target = equivalence(q)
  const equivalent = nodes.filter(
    (n) => !n.rule?.question && aligns(n, q) && equivalence(n.label) === target,
  )
  return equivalent.length === 1 ? equivalent[0] : undefined
}

function decision(e: Evaluation, found: Finding, selected: string[], formula?: string): Draft {
  let answer =
    found.value == null
      ? found.reason
      : found.rule && (found.rule.yes || found.rule.no)
        ? present(found) + '. ' + found.reason
        : found.label + ': ' + present(found)
  if (found.value != null && found.rule?.op === 'greater' && found.rule.yes) {
    const [a, b] = found.rule.inputs.map((id) => e.nodes.get(id)!)
    answer += ' ' + present(a) + ' vs. ' + present(b) + '.'
  }
  const kind =
    found.status === 'Derived'
      ? 'calculation'
      : found.status === 'Reported'
        ? 'fact'
        : found.status === 'Conflict'
          ? 'conflict'
          : 'gap'
  const report = [line(kind, found.label, answer, trace(e, selected))]
  if (found.rule && found.id !== 'query') report[0].root = found.id
  else if (found.rule && found.value != null && selected.length === 2)
    report[0].proof = [
      {
        op: found.rule.op,
        value: found.value,
        label: formula || found.label,
        inputs: [selected[0], selected[1]],
      },
    ]
  // A saved change formula already has a two-node derivation. Recover its
  // endpoints for the same graph strip as a newly planned comparison.
  const changes =
    found.rule?.op === 'change'
      ? [found]
      : found.rule?.inputs.map((id) => e.nodes.get(id)!).filter((n) => n?.rule?.op === 'change') || []
  const series = changes.flatMap((g) => {
    const [end, start] = g.rule!.inputs.map((id) => e.nodes.get(id)!.value)
    return typeof end === 'number' && typeof start === 'number' && typeof g.value === 'number'
      ? [
          {
            label:
              g.label === 'Result'
                ? e.nodes.get(g.rule!.inputs[0])!.label.replace(/ (FY)?\d{4}$/i, '')
                : g.label.replace(/ (growth|change)(?: FY| )?[\d–-]*$/i, ''),
            start,
            end,
            percent: g.value,
          },
        ]
      : []
  })
  if (series.length && found.status === 'Derived') report[0].series = series
  if (found.status === 'Conflict') {
    const upstream = unique(report[0].refs.map(({ doc, index }) => e.byId.get(doc)!.entries[index].label))
    const contested = [...e.nodes.values()].filter(
      (n) => !n.rule && n.status === 'Conflict' && upstream.includes(n.label),
    )
    if (contested.length) report.push(...conflicts(e, contested))
  }
  return { status: found.status, answer, selected, formula, report }
}

export function direct(
  e: Evaluation,
  idx: ReturnType<typeof index>,
  hits: Hit[],
  intent: Plan,
  question: string,
): Draft | undefined {
  const found = exact(e, hits, question, true)
  if (
    found &&
    (!intent.op || normalize(found.label) === normalize(question) || found.rule?.question === question)
  ) {
    const formula = found.rule
      ? operations[found.rule.op] +
        ' · ' +
        found.rule.inputs.map((id) => e.nodes.get(id)!.label).join(' ; ')
      : undefined
    return decision(e, found, [found.id], formula)
  }
  if (!intent.op || !intent.parts) return
  const inputs = intent.parts.map((part) => exact(e, retrieve(e, part, idx), part, false))
  if (!inputs.every((n): n is Finding => !!n)) return
  const ids = inputs.map((n) => n.id)
  const result = compute({ id: 'query', label: 'Result', inputs: ids, op: intent.op }, inputs)
  return decision(e, result, ids, operations[intent.op] + ' · ' + inputs.map((n) => n.label).join(' ; '))
}

function fallback(e: Evaluation, hits: Hit[], why?: string, trail = new Map<string, string>()): Draft {
  if (!hits.length)
    return unavailable(
      why || 'No available evidence matched. Try a field name, another date or a new source.',
    )
  const first = hits
    .filter((h) => e.nodes.get(h.id)!.sources.length)
    .slice(0, 4)
    .map((h) => h.id)
  const selected = unique([...trail.keys(), ...first]).slice(0, 6)
  if (!selected.length) return unavailable(why || 'No source can support an answer in this view.')
  const answer =
    why ||
    (trail.size
      ? 'Followed local references. These passages are leads, not a verified answer.'
      : 'Related passages, not a verified answer. Check the excerpts before drawing a conclusion.')
  const quotes = why
    ? []
    : selected.flatMap((id) => {
        const n = e.nodes.get(id)!
        if (!id.startsWith('t:') || !n.refs.length) return []
        const r = n.refs[0],
          doc = e.byId.get(r.doc)!,
          entry = doc.entries[r.index]
        return [
          line(
            'quote',
            doc.title + ' · ' + entry.locator + (trail.get(id) ? ' · via ' + trail.get(id) : ''),
            entry.quote,
            [r],
          ),
        ]
      })
  return {
    status: why ? 'Unknown' : 'Matches',
    answer,
    selected,
    report: quotes.length ? quotes : [line('gap', 'Not certified', answer, trace(e, selected))],
  }
}

export function adapt(
  e: Evaluation,
  hits: Hit[],
  intent: Plan,
  question: string,
  stage: Stage,
  idx: ReturnType<typeof index>,
): Draft {
  const fields = stage(
    'Resolver',
    () => catalog(e),
    (rows) =>
      rows.length + ' eligible fields. Re-plan from the entities, units and periods in this archive.',
  )
  const q = stage(
    'Planner · revision',
    () => parseQuestion(fields, question),
    (p) =>
      p.unknown ||
      (!p.metrics.length && !p.conflict
        ? 'No exact measure. Return search evidence only.'
        : [
            p.conflict ? 'resolve conflicts' : p.task,
            p.metrics.join(' / '),
            p.entities.join(', '),
            [p.first, p.last].filter(Boolean).join(' → '),
            p.explain ? 'seek attributed context' : '',
          ]
            .filter(Boolean)
            .join(' · ')),
  )
  if (q.conflict && q.unknown) return unavailable(q.unknown)
  if (q.conflict) {
    const conflictsFound = fields
      .filter(
        (f) =>
          f.finding.status === 'Conflict' &&
          (!q.metrics.length || q.metrics.includes(f.metric)) &&
          (!q.entities.length || q.entities.includes(f.entity)) &&
          (!q.last || q.last === f.year || (q.first !== undefined && q.first === f.year)) &&
          (!q.quarter || q.quarter === f.quarter),
      )
      .map((f) => f.finding)
    if (!conflictsFound.length)
      return unavailable(
        'No conflicting structured fields matched in this view. This does not rule out contradictory text.',
      )
    return {
      status: 'Conflict',
      answer:
        conflictsFound.length +
        ' disputed field' +
        (conflictsFound.length === 1 ? '' : 's') +
        '. ' +
        (conflictsFound.length > 8 ? 'Showing the first eight. ' : '') +
        'No majority vote.',
      selected: conflictsFound.slice(0, 8).map((n) => n.id),
      report: conflicts(e, conflictsFound),
    }
  }
  if (!q.metrics.length)
    return fallback(
      e,
      hits,
      intent.op
        ? 'The operands could not be resolved uniquely. Use exact labels or choose a year.'
        : undefined,
      intent.op ? undefined : expand(e, idx, question, hits, stage),
    )
  if (q.unknown) return fallback(e, hits, q.unknown)
  const { subjects, ...d } = compare(e, fields, q, stage)
  if (q.explain) {
    const series = d.report.filter((s) => s.series?.length === 2)
    // In "Which grew faster, A or B, and why?", the subject of the
    // explanation is the observed leader, not necessarily the first noun.
    let target = q
    if (q.compareMeasures && series.length === 1 && q.comparison) {
      const [a, b] = series[0].series!
      if (a.percent !== b.percent && a.percent > b.percent === (q.comparison === 'lower'))
        target = { ...q, metrics: q.metrics.toReversed() }
    }
    return explain(e, fields, target, hits, d, stage, subjects)
  }
  return d
}
