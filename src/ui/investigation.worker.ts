import { investigate } from '../engine/investigate.ts'
import { challenge, verifyReview } from '../engine/review.ts'
import type { Brief, Review } from '../engine/review.ts'
import type { Project, Scope } from '../engine/model.ts'

function inline(brief: Brief) {
  const r = challenge(brief)
  r.trace.channel = 'local'
  return r
}
function delegate(brief: Brief): Promise<Review> {
  if (typeof Worker === 'undefined') return Promise.resolve(inline(brief))
  return new Promise<Review>((resolve, reject) => {
    const child = new Worker(new URL('./audit.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => {
      child.terminate()
      reject(Error('Review timed out.'))
    }, 12000)
    child.onmessage = ({ data }) => {
      child.terminate()
      clearTimeout(timer)
      data.trace.channel = 'worker'
      resolve(data)
    }
    child.onerror = (e) => {
      e.preventDefault()
      child.terminate()
      clearTimeout(timer)
      reject(Error('Cannot load review worker.'))
    }
    child.postMessage(brief)
  }).catch(() => inline(brief)) // engines without nested module workers
}

self.onmessage = async ({
  data: { project, scope, question, neural },
}: {
  data: { project: Project; scope: Scope; question: string; neural: { id: string; score: number }[] }
}) => {
  try {
    const t = performance.now()
    const run = investigate(project, scope, question, (step) => postMessage({ step }), neural)
    postMessage({ dispatch: true })
    const completed: Review[] = []
    const messages = await Promise.all(
      (['withdrawal', 'chronology'] as const).map(async (kind) => {
        const brief = { kind, project, run }
        const review = await delegate(brief)
        if (!verifyReview(brief, review)) throw Error('Counterexample could not be reproduced.')
        completed.push(review)
        postMessage({ step: review.trace })
        return { kind, ...review }
      }),
    )
    run.steps.push(...completed.map((r) => r.trace))
    run.challenges = messages.flatMap(({ kind, scenario, changed, trials, effect }) =>
      scenario ? [{ kind, scenario, changed, trials, effect }] : [],
    )
    run.elapsed = performance.now() - t
    postMessage({ run })
  } catch (err) {
    postMessage({ error: String(err) })
  }
}
