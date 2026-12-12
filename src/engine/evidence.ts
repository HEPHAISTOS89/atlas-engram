import { cleared, entryKey, normalize, today, validDate, unique } from './model.ts'
import type { Evaluation, Finding, Op, Project, Rule, Scope, Source, Visibility } from './model.ts'

export const operations: Record<Op, string> = {
  difference: 'A − B',
  sum: 'A + B',
  share: 'A ÷ B × 100 (%)',
  change: 'Change from B to A (%)',
  ratio: 'A ÷ B',
  average: 'Average of A and B',
  days: 'Days from B to A',
  greater: 'A > B',
  atLeast: 'A ≥ B',
  equal: 'A = B',
  all: 'Both are yes',
}

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })
export function present(
  f: { value?: number | string; unit?: string; status?: string },
  compact = false,
): string {
  if (f.value == null) return f.status === 'Conflict' ? 'In dispute' : 'Unknown'
  const dollars = f.unit === 'USD'
  const numeric = typeof f.value === 'number'
  let val = String(f.value)
  if (numeric) {
    const n = Number(f.value)
    if (compact && Math.abs(n) >= 1e6) {
      val = Math.abs(n) >= 1e9 ? numberFormat.format(n / 1e9) + 'B' : numberFormat.format(n / 1e6) + 'M'
    } else
      val =
        n !== 0 && Math.abs(n) < 0.0001 ? Number(n.toPrecision(4)).toExponential() : numberFormat.format(n)
  }
  return dollars ? '$' + val : val + (f.unit ? (f.unit === '%' ? '' : ' ') + f.unit : '')
}

function temporal(doc: Source, valid: string, known: string): Visibility {
  if (doc.known > known) return 'Not yet known'
  if (doc.valid > valid) return 'Not yet valid'
  if (doc.until && doc.until <= valid) return 'Expired'
  return 'Available'
}
export function visibility(docs: Source[], scope: Scope): Map<string, Visibility> {
  const valid = scope.valid || today(),
    known = scope.known || today()
  const state = new Map<string, Visibility>(
    docs.map((d) => [
      d.id,
      scope.recorded && d.ingested && d.ingested.slice(0, 10) > scope.recorded
        ? 'Not recorded'
        : temporal(d, valid, known),
    ]),
  )
  const replaced = new Set(
    docs.filter((d) => d.replaces && state.get(d.id) === 'Available').map((d) => d.replaces),
  )
  const excluded = new Set(scope.excluded),
    absent = new Set(scope.absent)
  const protectedDocs = new Set(
    scope.handoffs?.filter((h) => h.owner.trim() && !absent.has(h.owner)).map((h) => h.doc),
  )
  for (const doc of docs) {
    if (state.get(doc.id) !== 'Available') continue
    // A withdrawn source does not spring back into use when its correction is withheld.
    if (replaced.has(doc.id)) state.set(doc.id, 'Superseded')
    else if (excluded.has(doc.id)) state.set(doc.id, 'Withheld')
    else if (doc.owners.length && !protectedDocs.has(doc.id) && doc.owners.every((x) => absent.has(x)))
      state.set(doc.id, 'Staff loss')
  }
  return state
}

const unitKey = (u: string) => (/^(usd|eur|gbp)$/i.test(u) ? u.toUpperCase() : u.trim())
function canonical(value: number | string, unit: string) {
  return JSON.stringify([typeof value, normalize(String(value)), unitKey(unit)])
}
export function compute(rule: Rule, inputs: Finding[]): Finding {
  const out: Finding = {
    id: rule.id,
    label: rule.label,
    rule,
    refs: [],
    unit: '',
    status: 'Unknown',
    reason: '',
    sources: unique(inputs.flatMap((n) => n.sources)),
  }
  const reject = (reason: string) => ({ ...out, reason })
  if (inputs.length < 2) return reject('At least two inputs are required.')
  const blocked = inputs.filter((n) => n.value == null)
  if (blocked.length) {
    if (blocked.some((n) => n.status === 'Conflict')) out.status = 'Conflict'
    return reject(
      blocked
        .map((n) => n.label + ' is ' + (n.status === 'Conflict' ? 'contested' : 'unknown'))
        .join('; ') + '.',
    )
  }
  const [a, b] = inputs,
    x = a.value as number,
    y = b.value as number
  const op = rule.op,
    isBoolean = op === 'greater' || op === 'atLeast' || op === 'all' || op === 'equal'
  const sameUnit = inputs.every((n) => unitKey(n.unit) === unitKey(a.unit))
  if (!sameUnit && op !== 'ratio') return reject('Input units do not agree. No conversion is assumed.')
  const vals = inputs.map((n) => n.value as number)
  if (op !== 'days' && op !== 'equal' && op !== 'all' && !vals.every(Number.isFinite))
    return reject('Numeric inputs are required.')
  if (['ratio', 'share', 'change'].includes(op) && y === 0) return reject('The denominator is zero.')
  if (op === 'change' && y < 0) return reject('A negative baseline has no unambiguous growth rate.')
  let unit = a.unit,
    value: number | string
  switch (op) {
    case 'sum':
      value = vals.reduce((v, n) => n + v, 0)
      break
    case 'average':
      value = vals.reduce((v, n) => n + v, 0) / vals.length
      break
    case 'difference':
      value = x - y
      unit = unit === '%' ? 'pp' : unit
      break
    case 'share':
      value = (x / y) * 100
      unit = '%'
      break
    case 'change':
      value = ((x - y) / y) * 100
      unit = '%'
      break
    case 'ratio':
      value = x / y
      unit = sameUnit ? '×' : (a.unit || '1') + ' / ' + (b.unit || '1')
      break
    case 'days': {
      if (!validDate(String(x)) || !validDate(String(y))) return reject('Dates must use YYYY-MM-DD.')
      value = (Date.parse(String(x)) - Date.parse(String(y))) / 86400000
      unit = 'days'
      break
    }
    case 'greater':
      value = x > y ? 'Yes' : 'No'
      break
    case 'atLeast':
      value = x >= y ? 'Yes' : 'No'
      break
    case 'equal':
      value = canonical(a.value!, a.unit) === canonical(b.value!, b.unit) ? 'Yes' : 'No'
      break
    case 'all':
      if (inputs.some((n) => !['yes', 'no'].includes(normalize(String(n.value)))))
        return reject('Inputs must all be Yes or No.')
      value = inputs.every((n) => normalize(String(n.value)) === 'yes') ? 'Yes' : 'No'
      break
  }
  if (typeof value === 'number' && !Number.isFinite(value))
    return reject('This calculation exceeds numeric limits.')
  return {
    ...out,
    status: 'Derived',
    value,
    unit: isBoolean ? '' : unit,
    reason: (isBoolean ? (value === 'Yes' ? rule.yes : rule.no) : undefined) || rule.note || operations[op],
  }
}

// One issuer may state a rounded number in the narrative and a more
// precise amount in its financial statements. Only reconcile *within* the
// very same document, with explicit decimal place value, currency, period
// and an exact table witness. Never average or vote across sources.
function reconcile(node: Finding, byId: Map<string, Source>) {
  if (node.sources.length !== 1 || node.refs.length < 2) return false
  const d = byId.get(node.sources[0])!
  const table = node.refs
    .map((r) => d.entries[r.index])
    .find(
      (x) =>
        x.assertion === 'measure' &&
        x.period &&
        x.entity &&
        x.unit &&
        typeof x.value === 'number' &&
        !x.increment &&
        x.locator.includes('(header '),
    )
  if (!table || typeof table.value !== 'number') return false
  const exact: Finding['refs'] = [],
    rounded: Finding['refs'] = []
  for (const ref of node.refs) {
    const other = d.entries[ref.index]
    if (
      other.unit !== table.unit ||
      other.period !== table.period ||
      other.entity !== table.entity ||
      other.metric !== table.metric ||
      typeof other.value !== 'number'
    )
      return false
    if (other.value === table.value) {
      exact.push(ref)
      continue
    }
    if (
      !other.increment ||
      other.increment < 1 ||
      Math.abs(other.value - table.value) >= other.increment / 2
    )
      return false
    rounded.push(ref)
  }
  if (!rounded.length) return false
  node.value = table.value
  node.unit = table.unit!
  node.refs = exact
  node.rounded = rounded
  node.reason =
    'The table supplies the calculation. Less precise figures in this filing agree within half their displayed increment.'
  return true
}

export function evaluate(p: Pick<Project, 'docs' | 'rules'>, scope = cleared()): Evaluation {
  const { docs, rules } = p,
    state = visibility(docs, scope)
  const byId = new Map(docs.map((d) => [d.id, d])),
    available = docs.filter((d) => state.get(d.id) === 'Available')
  const nodes = new Map<string, Finding>(),
    downstream = new Map<string, string[]>()
  const seen = new Map<string, Set<string>>()
  for (const doc of available)
    doc.entries.forEach((entry, index) => {
      const id = entryKey(doc, index)
      if (!nodes.has(id)) {
        nodes.set(id, {
          id,
          label: entry.label,
          status: 'Reported',
          unit: entry.unit || '',
          value: entry.value,
          reason: '',
          refs: [],
          sources: [],
        })
        seen.set(id, new Set())
      }
      const node = nodes.get(id)!
      node.refs.push({ doc: doc.id, index })
      if (node.sources.at(-1) !== doc.id) node.sources.push(doc.id)
      seen.get(id)!.add(canonical(entry.value, entry.unit || ''))
    })
  nodes.forEach((n) => {
    const values = seen.get(n.id)!.size
    if (values > 1) {
      if (reconcile(n, byId)) return
      n.status = 'Conflict'
      n.value = undefined
      n.unit = ''
      n.reason = values + ' incompatible values under the same label. No winner was chosen.'
    } else
      n.reason =
        n.sources.length === 1
          ? 'One source reports this value.'
          : n.sources.length + ' sources report the same value.'
  })
  // A single reversible intervention exists only in this evaluation. Original
  // excerpts and the append-only record are never edited by a simulation.
  const experiment = scope.intervention
  if (experiment && Number.isFinite(experiment.value)) {
    const target = nodes.get(experiment.field)
    if (
      target &&
      typeof target.value === 'number' &&
      target.status === 'Reported' &&
      experiment.value !== target.value
    ) {
      const before = present(target)
      target.hypothetical = true
      if (experiment.action === 'replace') {
        target.value = experiment.value
        target.status = 'Derived'
        target.reason =
          'Hypothesis replaces ' + before + '. Excerpts show the original, not the assumption.'
      } else {
        target.value = undefined
        target.status = 'Conflict'
        target.reason = 'Simulated disagreement with ' + before + '. The alternative is not a new source.'
      }
    }
  }
  // Existing formulas only point to earlier formulas or normalized observations.
  // Absent observations create named gaps, never zeros or their future values.
  for (const rule of rules) {
    const inputs = rule.inputs.map((id, inputIndex) => {
      if (!nodes.has(id)) {
        const label =
          rule.inputLabels?.[inputIndex] ||
          (id.startsWith('f:') ? id.slice(2).replace(/^./, (c) => c.toUpperCase()) : 'Missing input')
        nodes.set(id, {
          id,
          label,
          reason: 'No available source at these dates.',
          status: 'Unknown',
          refs: [],
          sources: [],
          unit: '',
        })
      }
      if (!downstream.has(id)) downstream.set(id, [])
      downstream.get(id)!.push(rule.id)
      return nodes.get(id)!
    })
    const result = compute(rule, inputs)
    if (inputs.some((x) => x.hypothetical)) {
      result.hypothetical = true
      result.reason = 'Simulated · ' + result.reason
    }
    nodes.set(rule.id, result)
  }
  return { scope, docs, available, state, byId, nodes, downstream }
}

export const supported = (e: Evaluation) => [...e.nodes.values()].filter((n) => n.value != null)
export function affected(before: Evaluation, after: Evaluation) {
  const changes: { id: string; before?: Finding; after?: Finding }[] = []
  for (const id of new Set([...before.nodes.keys(), ...after.nodes.keys()])) {
    const a = before.nodes.get(id),
      b = after.nodes.get(id)
    if (a?.status !== b?.status || a?.value !== b?.value || a?.unit !== b?.unit)
      changes.push({ id, before: a, after: b })
  }
  return changes
}
export function provenance(e: Evaluation, id: string) {
  const todo = [id],
    seen = new Set<string>()
  const refs: Finding['refs'] = []
  while (todo.length) {
    const key = todo.pop()!
    if (seen.has(key)) continue
    seen.add(key)
    const n = e.nodes.get(key)
    if (n) {
      refs.push(...n.refs)
      if (n.rule) todo.push(...n.rule.inputs.toReversed())
    }
  }
  return refs
}

export function linked(e: Evaluation, id: string) {
  const n = e.nodes.get(id)
  if (n) return unique([...(n.rule?.inputs || n.sources), ...(e.downstream.get(id) || [])])
  const d = e.byId.get(id)
  return d && e.state.get(id) === 'Available' ? unique(d.entries.map((_, i) => entryKey(d, i))) : []
}
