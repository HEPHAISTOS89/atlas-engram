import { investigate } from '../src/engine/investigate.ts'
import { challenge, verifyReview } from '../src/engine/review.ts'
import type { Work } from './journal.ts'
import type { Run } from '../src/engine/model.ts'

// Once both independent challenges arrive, a fresh coordinator reviews
// the evidence; no tentative result is made visible on the public API.
export function perform(t: Work) {
  const { task, project, run } = t
  if (task === 'inquiry') return investigate(project, t.scope, t.question)
  if (!run) throw Error('No initial result')
  if (task !== 'verify') return challenge({ kind: task, project, run })
  const replay = investigate(project, t.scope, t.question)
  if (
    replay.signature !== run.signature ||
    run.answer !== replay.answer ||
    replay.status !== run.status ||
    JSON.stringify(replay.cited) !== JSON.stringify(run.cited) ||
    JSON.stringify(replay.report) !== JSON.stringify(run.report)
  )
    throw Error('Derivation not reproducible')
  const challenges: Run['challenges'] = []
  const steps = [...run.steps]
  for (const kind of ['withdrawal', 'chronology'] as const) {
    const review = t[kind]
    if (!review || !verifyReview({ project, run, kind }, review)) throw Error('Unverified challenge')
    steps.push(review.trace)
    const { changed, trials, effect, scenario } = review
    if (scenario) challenges.push({ kind, changed, trials, effect, scenario })
  }
  steps.push({
    actor: 'Reconciliation',
    ms: replay.elapsed,
    detail: 'Recomputed answer, support and report. Replayed both reviews.',
  })
  return { ...run, steps, challenges }
}
