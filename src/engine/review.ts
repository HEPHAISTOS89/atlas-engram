// A protocol between the enquiry worker and its two challengers. Neither
// challenger has write access to the desk, or a way to expand the scope.
import { investigate, sameExperiment, runState } from './investigate.ts'
import { evaluate, provenance } from './evidence.ts'
import { entryKey, unique, validDate } from './model.ts'
import type { Evaluation, Project, Run, Scope, Trace } from './model.ts'

export type Brief = { kind: 'withdrawal' | 'chronology'; project: Project; run: Run }
export type Review = {
  trace: Trace
  scenario?: Scope
  changed: string[]
  trials: number
  effect?: 'answer' | 'support' | 'blocked'
}

// Only a proposed witness earns the more expensive end-to-end replay. This
// repeats the original question, not just the affected arithmetic. A relative
// date may now resolve to a different window: a different answer is not a
// refutation of the earlier facts. No hidden input values leave this function.
function replay(project: Project, run: Run, scope: Scope): NonNullable<Review['effect']> {
  const after = investigate(project, scope, run.question)
  const asserted = (r: Run) => r.status === 'Derived' || r.status === 'Reported'
  if (asserted(run) && !asserted(after)) return 'blocked'
  return after.status !== run.status || after.answer !== run.answer ? 'answer' : 'support'
}
const descriptions = {
  blocked: 'Replaying the question no longer yields a verified result.',
  answer: 'Replaying the question changes the answer or its status.',
  support: 'Selected evidence changes, but the answer text and status remain the same.',
}

function delta(a: Evaluation, b: Evaluation, targets: string[]) {
  return targets.filter((id) => {
    const x = a.nodes.get(id),
      y = b.nodes.get(id)
    return x?.status !== y?.status || x?.value !== y?.value || x?.unit !== y?.unit
  })
}

export function challenge({ project, run, kind }: Brief): Review {
  const t = performance.now()
  const e = evaluate(project, run.scope),
    targets = run.selected
  const actor = kind === 'chronology' ? 'Historian' : 'Skeptic'
  let trials = 0
  function result(detail: string, changed: string[] = [], scenario?: Scope): Review {
    const effect = scenario ? replay(project, run, scenario) : undefined
    if (effect) {
      detail += ' ' + descriptions[effect]
      if (run.results.some((h) => h.neural != null))
        detail += ' Replay uses the symbolic index, not a fresh embedding search.'
    }
    return { trace: { actor, ms: performance.now() - t, detail }, trials, changed, scenario, effect }
  }
  if (!targets.length) return result('No resolved target to test.')
  const ids = unique(targets.flatMap((id) => provenance(e, id).map((ref) => ref.doc)))
  const docs = ids.map((id) => e.byId.get(id)!).filter((d) => e.state.get(d.id) === 'Available')
  if (!docs.length) return result('No accessible support for a counterfactual.')
  function trial(scope: Scope) {
    trials++
    return delta(e, evaluate(project, scope), targets)
  }
  if (kind === 'chronology') {
    // Rewind knowledge, not effective time. We only report a transition, never
    // the value of a superseded, withdrawn or future observation.
    const dates = unique(docs.map((d) => d.known))
      .sort()
      .reverse()
    for (const date of dates.slice(0, 8)) {
      const day = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10)
      if (day.length !== 10) continue
      const scope = { ...run.scope, known: day }
      const changed = trial(scope)
      if (changed.length)
        return result(
          'Before ' +
            date +
            ', ' +
            changed.length +
            ' selected ' +
            (changed.length === 1 ? 'finding was' : 'findings were') +
            ' different or missing. Effective date held fixed.',
          changed,
          scope,
        )
    }
    return result('No change across ' + trials + ' earlier knowledge cutoffs tested.')
  }

  // Search direct cuts before trying paired removals; stop at the first
  // counterexample, with a bounded number of full re-evaluations.
  const candidates = docs.slice(0, 8)
  const keys = new Set(
    targets.flatMap((id) => provenance(e, id).map((ref) => entryKey(e.byId.get(ref.doc)!, ref.index))),
  )
  const contested = [...keys].filter((k) => e.nodes.get(k)?.status === 'Conflict').length
  const intro = contested ? contested + ' conflicting input' + (contested === 1 ? '' : 's') + '. ' : ''
  const test = (cut: typeof docs) => {
    const scope = { ...run.scope, excluded: unique([...run.scope.excluded, ...cut.map((d) => d.id)]) }
    const changed = trial(scope)
    if (changed.length)
      return result(
        intro +
          'Removing ' +
          cut.map((d) => d.title).join(' and ') +
          ' changes the selected evidence or its result. ' +
          trials +
          ' withdrawal test' +
          (trials === 1 ? '' : 's') +
          '.',
        changed,
        scope,
      )
  }
  for (const d of candidates) {
    const hit = test([d])
    if (hit) return hit
  }
  for (let i = 0; i < candidates.length && trials < 12; i++)
    for (let j = i + 1; j < candidates.length && trials < 12; j++) {
      const hit = test([candidates[i], candidates[j]])
      if (hit) return hit
    }
  return result(
    intro + 'No result changed in ' + trials + ' withdrawal tests. Not an exhaustive guarantee.',
  )
}

// Reproduce proposed counterexamples in the coordinator. Never trust a
// specialist's message merely because it finished first.
export function verifyReview(brief: Brief, review: Review) {
  if (
    !Number.isInteger(review.trials) ||
    review.trials < 0 ||
    review.trials > (brief.kind === 'chronology' ? 8 : 12)
  )
    return false
  if (!review.scenario) {
    // A worker must not be able to suppress a discovered cut merely by
    // returning an empty array. Recheck a negative bounded search too.
    if (review.changed.length || review.effect !== undefined) return false
    const check = challenge(brief)
    return !check.scenario && review.trials === check.trials
  }
  const { project, run, kind } = brief,
    a = run.scope,
    b = review.scenario
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((s, i) => s === y[i])
  if (b.valid !== a.valid || !sameExperiment(a, b) || !a.excluded.every((id) => b.excluded.includes(id)))
    return false
  const current = evaluate(project, a)
  if (!review.trials || runState(current, run) !== 'Current') return false
  const provenanceIds = unique(run.selected.flatMap((id) => provenance(current, id).map((r) => r.doc)))
  if (kind === 'chronology') {
    if (!validDate(b.known) || b.known >= a.known || !same(a.excluded, b.excluded)) return false
    if (
      !provenanceIds.some(
        (id) => Date.parse(current.byId.get(id)!.known) - Date.parse(b.known) === 86400000,
      )
    )
      return false
  } else {
    const extra = b.excluded.filter((id) => !a.excluded.includes(id))
    if (
      b.known !== a.known ||
      unique(b.excluded).length !== b.excluded.length ||
      !extra.length ||
      extra.length > 2 ||
      extra.some((id) => !provenanceIds.includes(id))
    )
      return false
  }
  const changed = delta(current, evaluate(project, b), run.selected)
  return changed.length > 0 && same(changed, review.changed) && review.effect === replay(project, run, b)
}
