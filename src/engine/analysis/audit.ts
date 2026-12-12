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
const token = (r: Ref) => r.doc + '\0' + r.index
type Candidate = Pick<Run, 'report' | 'selected' | 'cited' | 'status'>
export function independent(e: Evaluation, proposal: Candidate) {
  let arithmetic = 0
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
  return { ok, arithmetic, visited: visited.size }
}
