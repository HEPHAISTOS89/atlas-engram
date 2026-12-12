import { compute, evaluate, provenance } from './evidence.ts'
import { uid, type Finding, type Project, type Rule, type Run, type Statement } from './model.ts'

// Materialize the actual calculation tree discovered by the planner. The
// compiler accepts only arithmetic over findings in this run. It can attach
// stable edges; it cannot write observations. Equal expressions share a node.
export function retain(raw: Project, run: Run, canAppend = true): Project {
  const sameHead = run.documents === raw.docs.length && run.formulas === raw.rules.length
  if (!sameHead) return { ...raw, runs: [run, ...raw.runs] }
  const e = evaluate(raw, run.scope)
  const rules = [...raw.rules]
  const roots = new Set<string>()
  const report = run.report?.map((item): Statement => {
    const proof = item.proof
    if (!proof || !proof.length || proof.length > 5) return item
    const pending: Rule[] = []
    const derived: Finding[] = []
    for (const step of proof) {
      const args = step.inputs.map((id) =>
        typeof id === 'number' ? derived[id] : run.selected.includes(id) ? e.nodes.get(id) : undefined,
      )
      if (args.length !== 2 || !args.every((n): n is Finding => !!n && n.value != null)) return item
      const inputs = args.map((n) => n.id)
      const prior = rules.find(
        (r) => r.op === step.op && r.inputs.length === 2 && r.inputs.every((id, j) => id === inputs[j]),
      )
      const existing = prior && e.nodes.get(prior.id)
      if (existing?.value != null) {
        derived.push(existing)
        continue
      }
      if (!canAppend || rules.length + pending.length >= 4000) return item
      const rule: Rule = {
        id: 'r:proof:' + uid(),
        op: step.op,
        label: step.label.slice(0, 240),
        inputs,
        inputLabels: args.map((n) => n.label),
        note: 'Discovered during an investigation. Recomputed from the evidence in this view.',
      }
      const n = compute(rule, args)
      if (n.value == null) return item
      derived.push(n)
      pending.push(rule)
    }
    const top = derived.at(-1)!
    const targets = new Set(item.refs.map((r) => r.doc + '/' + r.index))
    const trial = { ...e, nodes: new Map(e.nodes) }
    derived.forEach((n) => trial.nodes.set(n.id, n))
    const refs = provenance(trial, top.id)
    if (
      !refs.length ||
      refs.some((r) => !targets.has(r.doc + '/' + r.index)) ||
      targets.size !== refs.length
    )
      return item
    derived.forEach((n) => e.nodes.set(n.id, n))
    rules.push(...pending)
    roots.add(top.id)
    return { ...item, root: top.id }
  })
  const receipt = { ...run, formulas: rules.length, report }
  return {
    ...raw,
    rules,
    runs: [receipt, ...raw.runs],
    focus: roots.size && canAppend ? [...roots][0] : raw.focus,
  }
}
