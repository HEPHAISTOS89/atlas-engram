import { affected, evaluate, provenance } from './evidence.ts'
import {
  key,
  normalize,
  unique,
  type Evaluation,
  type Project,
  type Rule,
  type Scope,
  type Source,
} from './model.ts'

// Build a time-series graph from actual observations. A formula knows no answer;
// it keeps both dependencies, so a withdrawal or restatement can propagate.
// Rules are append-only, preserving all old snapshot boundaries.
export function linkSeries(p: Project): Project {
  const streams = new Map<
    string,
    { token: string; metric: string; entity: string; points: Map<number, string> }
  >()
  for (const d of p.docs)
    for (const e of d.entries) {
      if (typeof e.value !== 'number' || e.prose) continue
      const hit = e.label.match(/^(?:(.+?) · )?(.+?)\s+(?:FY)?(\d{4})$/i)
      if (!hit || /\bQ[1-4]\b/i.test(e.label)) continue
      const entity = e.entity || hit[1] || '',
        metric = e.metric || hit[2],
        year = +hit[3]
      const token = normalize([entity, metric, e.unit].join('|'))
      if (!streams.has(token)) streams.set(token, { token, metric, entity, points: new Map() })
      streams.get(token)!.points.set(year, e.label)
    }
  const ids = new Set(p.rules.map((r) => r.id))
  const extra: Rule[] = []
  for (const { token, metric, entity, points } of streams.values()) {
    const years = [...points.keys()].sort((a, b) => a - b)
    for (let i = 1; i < years.length && extra.length < 1000; i++) {
      const end = years[i]
      for (const start of unique([years[i - 1], ...(i === years.length - 1 ? [years[0]] : [])])) {
        const id = 'r:trend:' + JSON.stringify([token, start, end])
        if (ids.has(id)) continue
        const labels = [points.get(end)!, points.get(start)!]
        const inputs = labels.map(key)
        if (
          p.rules.some((r) => r.op === 'change' && r.inputs[0] === inputs[0] && r.inputs[1] === inputs[1])
        )
          continue
        ids.add(id)
        extra.push({
          id,
          label: (entity ? entity + ' · ' : '') + metric + ' change ' + start + '–' + end,
          inputs,
          inputLabels: labels,
          op: 'change',
          note: 'Generated from a fiscal series. Relative change, not annualized.',
        })
      }
    }
  }
  return extra.length ? { ...p, rules: [...p.rules, ...extra] } : p
}

export const baseline = (s: Scope): Scope => ({
  ...s,
  excluded: [],
  absent: [],
  intervention: undefined,
  handoffs: undefined,
})
export const inExperiment = (s: Scope) =>
  !!(s.excluded.length || s.absent.length || s.intervention || s.handoffs?.length)

export function comparableFields(e: Evaluation, id: string) {
  const basis = e.nodes.get(id)?.sources || [id]
  const fields = [...e.nodes.values()].filter((n) => !n.rule && typeof n.value === 'number')
  const refs = new Set(provenance(e, id).map((r) => r.doc + '/' + r.index))
  const rank = (f: (typeof fields)[number]) =>
    f.refs.some((r) => refs.has(r.doc + '/' + r.index))
      ? 2
      : f.sources.some((x) => basis.includes(x))
        ? 1
        : 0
  return fields.sort((a, b) => rank(b) - rank(a))
}

// Exact minimum source cut for a monotone dependency graph of supported
// leaves: remove every witness of any one leaf. We still replay the proposal
// through the evaluator: a conflict or supersession may invalidate assumptions.
export function cutSets(p: Project, e: Evaluation, root: string, limit = 8) {
  const related = provenance(e, root)
  const grouped = new Map<string, Set<string>>()
  for (const { doc, index } of related) {
    const f = e.byId.get(doc)!.entries[index]
    const token = f.prose ? doc + '/' + index : key(f.label)
    if (!grouped.has(token)) grouped.set(token, new Set())
    grouped.get(token)!.add(doc)
  }
  const seen = new Set<string>()
  const sets = [...grouped.values()]
    .map((s) => [...s].sort())
    .filter((s) => {
      const token = JSON.stringify(s)
      if (seen.has(token)) return false
      seen.add(token)
      return true
    })
    .sort((a, b) => a.length - b.length)
  return sets.slice(0, limit).flatMap((cut) => {
    const after = evaluate(p, { ...e.scope, excluded: unique([...e.scope.excluded, ...cut]) })
    const a = e.nodes.get(root),
      b = after.nodes.get(root)
    return a?.status === b?.status && a?.value === b?.value
      ? []
      : [{ cut, impact: affected(e, after).length }]
  })
}

export function lossReport(p: Project, before: Evaluation, after: Evaluation) {
  const projects =
    p.organization?.projects ??
    p.rules.filter((r) => !before.downstream.has(r.id)).map((r) => ({ name: r.label, roots: [r.id] }))
  const removed = before.available.filter((d) => after.state.get(d.id) !== 'Available')
  const isBroken = (id: string) => before.nodes.get(id)?.value != null && after.nodes.get(id)?.value == null
  const atRisk = projects.filter((x) => x.roots.some(isBroken))
  const projected = removed
    .map((source) => {
      const projects = atRisk
        .filter((p) => p.roots.some((id) => before.nodes.get(id)?.sources.includes(source.id)))
        .map((p) => p.name)
      const keys = new Set(source.entries.map((e) => key(e.label)))
      const seen = new Set<string>()
      const pending = [...keys]
      while (pending.length) {
        const k = pending.pop()!
        if (seen.has(k)) continue
        seen.add(k)
        pending.push(...(before.downstream.get(k) || []))
      }
      const affected = [...seen].filter(isBroken).length
      return { source, projects, affected }
    })
    .sort((a, b) => b.projects.length - a.projects.length || b.affected - a.affected)
  const singles = before.available.filter(
    (d) =>
      d.owners.length === 1 &&
      !after.scope.handoffs?.some((h) => h.doc === d.id && !after.scope.absent.includes(h.owner)),
  )
  return { atRisk, projected, singles }
}

// No observed HR data. In each simulated team, a different combination of
// individual, shared and cross-team records contributes to downstream projects.
export function organization(): Project {
  const rosters: Record<string, string[]> = {
    'Data systems': ['Nora Vale', 'Cal Reed', 'Ada Park', 'Ian Dunn'],
    Operations: ['Leon Shah', 'Jude Bell', 'Mina Shaw', 'Arthur Pike'],
    Design: ['Lena Bond', 'Ari Ray', 'Ben Lin', 'Mari Lane'],
    Analytics: ['Jon Star', 'Sia Reed', 'Lou Bird', 'Liv Snow'],
    Partnerships: ['Iris Page', 'Alma Shaw', 'Alex Moss', 'Lee Knox'],
    Infrastructure: ['Eli Fox', 'Nina Hunt', 'Theo Moon', 'Luca Gray'],
  }
  const deliverables = [
    'Instrument catalog',
    'Service handbook',
    'Interface library',
    'Calibration review',
    'Supplier agreement',
    'Recovery playbook',
  ]
  const topics = [
    'Assumptions',
    'Validation notes',
    'Stewardship',
    'Change record',
    'Dependencies',
    'Continuity',
  ]
  const docs: Source[] = [],
    rules: Rule[] = []
  const teams = Object.keys(rosters)
  const projects = [
    'Harbor migration',
    'Studio opening',
    'Northwind release',
    'Research exchange',
    'Partner onboarding',
    'Regional expansion',
  ]
  const bundles = teams.map((department, i) => {
    const names = rosters[department]
    const sources = topics.map((topic, j) => {
      const name = deliverables[i] + ' · ' + topic
      const owners = [
        [names[0]],
        [names[1], names[0]],
        [names[2]],
        [names[3], names[1]],
        [names[3], rosters[teams[(i + 1) % teams.length]][0]],
        [],
      ][j]
      const date = '2025-' + String(i + 1).padStart(2, '0') + '-' + String(10 + j).padStart(2, '0')
      const text = name + ': Yes'
      docs.push({
        id: 'd:studio-' + i + '-' + j,
        title: name,
        owners,
        department,
        format: 'Checklist',
        valid: date,
        known: date,
        origin: 'Synthetic',
        text,
        entries: [{ label: name, value: 'Yes', locator: 'Continuity checklist · ' + topic, quote: text }],
        note: 'Fictional custody scenario. A Yes records that one required step has a witness; not a guarantee of success.',
      })
      return key(name)
    })
    while (sources.length > 1) {
      const pair = sources.splice(0, 2)
      const id = 'r:part-' + i + '-' + sources.length
      rules.push({
        id,
        op: 'all',
        label: deliverables[i] + ' · ' + (sources.length ? 'Review ' + (5 - sources.length) : 'Ready'),
        inputs: pair,
      })
      sources.push(id)
    }
    return sources[0]
  })
  const records = [
    [
      'Infrastructure',
      'Migration review',
      'The Harbor release has been approved for deployment.',
      'Harbor migration was approved.',
    ],
    [
      'Operations',
      'Operations handoff',
      'The Harbor release was rejected and cannot be deployed.',
      'Harbor migration was rejected.',
    ],
    ['Design', 'Interface review', 'The Harbor review covered the accessible color palette.', ''],
    [
      'Analytics',
      'Readiness meeting',
      'The Harbor rollout requires a signed handover from Operations.',
      '',
    ],
  ]
  records.forEach(([team, name, quote, decision], i) => {
    const entries: Source['entries'] = [
      { locator: 'Note · line 1', quote, label: name, value: quote, prose: true },
    ]
    if (decision)
      entries.push({
        label: 'Harbor migration · Approved',
        value: i === 0 ? 'Yes' : 'No',
        quote: decision,
        assertion: 'polarity',
        locator: 'Note · line 2',
      })
    docs.push({
      id: 'd:meeting-' + i,
      title: name,
      valid: '2025-07-01',
      known: '2025-07-0' + (i + 1),
      owners: [rosters[team][0]],
      origin: 'Synthetic',
      department: team,
      format: 'Text',
      text: [quote, decision].filter(Boolean).join('\n'),
      entries,
      note: 'Fictional meeting record. Approval is a separate question from whether required checklists are documented.',
    })
  })
  const roots = projects.map((name, i) => {
    const id = 'r:program-' + i
    rules.push({
      id,
      label: name + ' ready',
      op: 'all',
      inputs: [bundles[i], bundles[(i + 1) % teams.length]],
      note: 'Both supporting workstreams need all their records.',
    })
    return { name, roots: [id] }
  })
  return {
    id: 'network',
    title: 'The handover',
    domain: 'Organizational memory',
    origin: 'Synthetic',
    version: 0,
    modified: '',
    docs,
    rules,
    runs: [],
    snapshots: [],
    focus: roots[0].roots[0],
    description: 'Simulate a team leaving. Prioritize the records that keep dependent programs supported.',
    tips: [
      'What breaks if Nora Vale leaves?',
      'Who holds the evidence for Harbor migration?',
      'Recovery playbook · Ready',
      'Interface library · Dependencies',
    ],
    question: 'Harbor migration ready',
    organization: { teams: rosters, projects: roots },
  }
}
