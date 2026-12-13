import { readOriginals } from './original.ts'
import type { Evaluation, Finding, Op, Ref, Run } from '../model.ts'

// Independent arithmetic checker. It deliberately imports neither compute()
// nor the query planner. Reconstruct the inputs of each proof step and
// compare a rational calculation over the printed base quantities with the
// binary floating-point answer from the analyst. This cannot vouch for an
// issuer's statement or detect a shared upstream extraction error.
type Scalar = number | string
function frac(value: number): [bigint, bigint] {
  const [base, exponent] = String(value).toLowerCase().split('e')
  const decimal = Number(exponent || 0) - (base.split('.')[1]?.length || 0)
  const integer = BigInt(base.replace('.', ''))
  return decimal < 0 ? [integer, 10n ** BigInt(-decimal)] : [integer * 10n ** BigInt(decimal), 1n]
}
export function confirms(operation: Op, args: Scalar[], result: Scalar) {
  if (args.length !== 2) return false
  const [x, y] = args
  if (operation === 'equal' || operation === 'all') {
    const normalize = (x: Scalar) => String(x).trim().normalize('NFKC').replace(/\s+/g, ' ').toLowerCase()
    const same =
      operation === 'equal'
        ? typeof x === typeof y && normalize(x) === normalize(y)
        : normalize(x) === 'yes' && normalize(y) === 'yes'
    return result === (same ? 'Yes' : 'No')
  }
  if (operation === 'days') {
    if (typeof x !== 'string' || typeof y !== 'string') return false
    return Date.parse(x) - Date.parse(y) === Number(result) * 86400000
  }
  if (typeof x !== 'number' || typeof y !== 'number' || ![x, y].every(Number.isFinite)) return false
  const [a, b] = frac(x),
    [c, d] = frac(y)
  const left = a * d,
    right = b * c,
    den = b * d
  if (operation === 'greater' || operation === 'atLeast') {
    const yes = operation === 'greater' ? left > right : left >= right
    return result === (yes ? 'Yes' : 'No')
  }
  if (typeof result !== 'number' || !Number.isFinite(result)) return false
  let numerator: bigint, denominator: bigint
  switch (operation) {
    case 'change':
      if (y <= 0) return false
      numerator = 100n * (left - right)
      denominator = right
      break
    case 'ratio':
      numerator = left
      denominator = right
      break
    case 'share':
      numerator = 100n * left
      denominator = right
      break
    case 'difference':
      numerator = left - right
      denominator = den
      break
    case 'sum':
      numerator = left + right
      denominator = den
      break
    case 'average':
      numerator = left + right
      denominator = den * 2n
      break
    default:
      return false
  }
  if (!denominator) return false
  const [r, s] = frac(result)
  // Compare by cross multiplication to avoid converting large integers to
  // an infinite intermediate. Numerical tolerance is not a rounding policy.
  const abs = (v: bigint) => (v < 0n ? -v : v)
  return abs(r * denominator - numerator * s) * 1000000000000n <= abs(denominator * s) + abs(numerator * s)
}

// A narrative inference is not an equation. For the supported types, bind
// the exact numeric role as well: gross ≠ after tax; a change ≠ a level.
// Inspect only the references for this statement, never the entire corpus.
function checkDisclosure(e: Evaluation, s: NonNullable<Run['report']>[number]) {
  const text = s.refs.map((r) => e.byId.get(r.doc)?.entries[r.index]?.quote ?? '')
  const numbers = (str: string) =>
    [...str.matchAll(/\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s+(million|billion)\b/gi)].map(
      (m) => m[1].replaceAll(',', '') + '/' + m[2].toLowerCase(),
    )
  const figures = numbers(s.body)
  const cad = /\bCA\$/.test(s.body)
  if (cad && !text.some((t) => /amounts are expressed in Canadian dollars/i.test(t))) return -1
  if (s.title === 'After-tax gain') {
    if (figures.length !== 1) return -1
    const pair = text.flatMap((t) => [...t.matchAll(/\((\$[\d,.]+ (?:million|billion)) after tax\b/gi)])
    return pair.length === 1 && numbers(pair[0][1])[0] === figures[0] ? 1 : -1
  }
  if (s.title.startsWith('Adjusted net income · ')) {
    const pairs = text.filter((t) => /adjusted net income was/i.test(t)).map(numbers)
    if (figures.length !== 2 || pairs.length !== 1 || pairs[0].join() !== figures.join()) return -1
    const [a, b] = figures.map((v) => Number(v.split('/')[0]))
    if (s.body.endsWith('higher') ? a <= b : !s.body.endsWith('lower') || a >= b) return -1
    return 2
  }
  if (s.title === 'Transaction impact · CET1') {
    const clause = s.body.match(/^([+-][\d.]+) bp\b/)
    const changes = text.flatMap((t) => [
      ...t.matchAll(
        /\b(increased|decreased)\b[^.]{0,82}?\bCET1\b[^.]{0,45}?\b(\d+(?:\.\d+)?) (?:basis points|bps)\b/gi,
      ),
    ])
    if (!clause || changes.length !== 1) return -1
    const [, direction, delta] = changes[0]
    return Number(clause[1]) === Number(delta) * (/^increased$/i.test(direction) ? 1 : -1) ? 1 : -1
  }
  return 0
}

const token = (r: Ref) => r.doc + '\0' + r.index
type Candidate = Pick<Run, 'report' | 'selected' | 'cited' | 'status'> & Partial<Pick<Run, 'answer'>>
// Check the delivered statement too, not just the agreement of its inputs.
// Single literal reports have an unambiguous label + amount contract.
function matchesDisplay(f: Finding, text: string) {
  const x = f.value
  if (typeof x !== 'number') return true
  const v =
    x !== 0 && Math.abs(x) < 0.0001
      ? Number(x.toPrecision(4)).toExponential()
      : x.toLocaleString('en-US', { maximumFractionDigits: 4 })
  const rendered = f.unit === 'USD' ? '$' + v : v + (f.unit ? (f.unit === '%' ? '' : ' ') + f.unit : '')
  return text === f.label + ': ' + rendered
}
export function independent(e: Evaluation, proposal: Candidate) {
  let arithmetic = 0,
    disclosures = 0
  const evidence = new Set(proposal.cited.map(token))
  const selected = new Set(proposal.selected)
  const visited = new Set<string>()
  let ok = true
  const check = (op: Op, args: Scalar[], value: Scalar) => {
    arithmetic++
    if (!confirms(op, args, value)) ok = false
  }
  const visit = (id: string): Finding | undefined => {
    const n = e.nodes.get(id)
    if (!n) {
      ok = false
      return
    }
    if (visited.has(id)) return n
    visited.add(id)
    if (n.rule) {
      const inputs = n.rule.inputs.map(visit).map((a) => a?.value)
      if (n.value != null) {
        if (!inputs.every((v): v is Scalar => v != null)) ok = false
        else check(n.rule.op, inputs, n.value)
      }
    }
    for (const r of n.refs) {
      const entry = e.byId.get(r.doc)?.entries[r.index]
      if (e.state.get(r.doc) !== 'Available' || !entry || !evidence.has(token(r))) ok = false
      if (!n.hypothetical && typeof n.value === 'number' && n.value !== entry?.value) ok = false
    }
    return n
  }
  if (proposal.status !== 'Unknown') selected.forEach(visit)
  if (
    proposal.status === 'Reported' &&
    proposal.answer !== undefined &&
    proposal.selected.length === 1 &&
    proposal.report?.length === 1
  ) {
    const finding = e.nodes.get(proposal.selected[0]),
      s = proposal.report[0]
    if (
      finding &&
      !finding.rule &&
      s.kind === 'fact' &&
      s.title === finding.label &&
      typeof finding.value === 'number' &&
      (s.body !== proposal.answer || !matchesDisplay(finding, proposal.answer))
    )
      ok = false
  }
  for (const s of proposal.report || []) {
    if (s.refs.some((r) => !evidence.has(token(r)))) ok = false
    const seq: Scalar[] = []
    const leaves = new Set<string>()
    const collect = (id: string) => {
      if (leaves.has(id)) return
      leaves.add(id)
      const n = e.nodes.get(id)
      n?.rule?.inputs.forEach(collect)
    }
    if (s.kind === 'inference') {
      const grounded = checkDisclosure(e, s)
      if (grounded < 0) ok = false
      else disclosures += grounded
    }
    if (s.kind !== 'calculation') continue
    for (const step of s.proof || []) {
      const args = step.inputs.map((index) => {
        if (typeof index === 'number') return seq[index]
        if (!selected.has(index)) return
        collect(index)
        return visit(index)?.value
      })
      if (!args.every((x): x is Scalar => x != null)) {
        ok = false
        break
      }
      check(step.op, args, step.value)
      seq.push(step.value)
    }
    if (s.root) collect(s.root)
    if (leaves.size) {
      const actual = new Set([...leaves].flatMap((id) => e.nodes.get(id)?.refs.map(token) || []))
      if (
        s.refs.some((r) => !actual.has(token(r))) ||
        [...actual].some((k) => !s.refs.some((r) => token(r) === k))
      )
        ok = false
    }
    for (const [i, series] of (s.series || []).entries()) {
      if (s.proof?.[i]?.op === 'change') {
        const [last, first] = s.proof[i].inputs
        if (
          typeof first !== 'string' ||
          typeof last !== 'string' ||
          e.nodes.get(first)?.value !== series.start ||
          e.nodes.get(last)?.value !== series.end ||
          seq[i] !== series.percent
        )
          ok = false
      } else if (!s.annualizedYears) {
        check('change', [series.end, series.start], series.percent)
      } else {
        const rate = 100 * ((series.end / series.start) ** (1 / s.annualizedYears) - 1)
        if (!Number.isFinite(rate) || Math.abs(rate - series.percent) > 1e-10 * (1 + Math.abs(rate)))
          ok = false
        arithmetic++
      }
    }
  }
  const originals = readOriginals(e, proposal.cited)
  return { ok: ok && originals.ok, arithmetic, disclosures, visited: visited.size, originals }
}
