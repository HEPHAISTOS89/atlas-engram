import { once } from 'node:events'
import { workerData, parentPort } from 'node:worker_threads'
import { setTimeout } from 'node:timers/promises'
import { Journal } from './journal.ts'
import { perform } from './process.ts'

const { path, leaseMs } = workerData
const store = new Journal(path)
try {
  for (;;) {
    const t = store.claim(leaseMs)
    if (!t) {
      if (!store.stats().some((s) => s.status === 'pending')) break
      await setTimeout(50)
      continue
    }
    // Claim is durable before work begins. Keep an explicit start barrier so
    // a supervisor can test death between claim and compute without racing a
    // fast worker that has already committed.
    const gate = once(parentPort!, 'message')
    parentPort!.postMessage({
      event: 'claimed',
      task: t.task,
      job: t.job,
      attempt: t.attempt,
      expiry: t.expiry,
    })
    const [ack] = await gate
    if (ack !== t.job) throw Error('Unexpected work authorization.')
    const started = performance.now()
    try {
      const recorded = store.settle(t, perform(t))
      parentPort!.postMessage({
        event: recorded ? 'accepted' : 'stale',
        task: t.task,
        job: t.job,
        ms: performance.now() - started,
      })
    } catch {
      store.settle(t, null)
      // Trace ids and task type, never questions, evidence or arbitrary errors.
      parentPort!.postMessage({ event: 'fault', task: t.task, job: t.job, ms: performance.now() - started })
    }
  }
} finally {
  store.close()
}
