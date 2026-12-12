import { Worker } from 'node:worker_threads'
type Event = {
  event: 'accepted' | 'claimed' | 'stale' | 'fault'
  task: string
  job: string
  attempt?: number
  expiry?: number
  ms?: number
}
export async function drain(
  path: string,
  workers = 2,
  leaseMs = 60000,
  onEvent?: (e: Event) => void | 'interrupt',
) {
  if (!Number.isInteger(workers) || workers < 1 || workers > 8)
    throw Error('Choose between one and eight workers.')
  const active = new Set<Worker>()
  let stopping = false
  let failures = 0
  async function slot() {
    for (;;) {
      if (stopping) return
      const worker = new Worker(new URL('./worker.ts', import.meta.url), {
        workerData: { path, leaseMs },
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      })
      active.add(worker)
      let timer: NodeJS.Timeout | undefined, error: Error | undefined
      const status = await new Promise<number>((resolve) => {
        worker.on('message', (e: Event) => {
          clearTimeout(timer)
          if (e.event === 'claimed')
            timer = setTimeout(() => worker.terminate(), Math.max(1, e.expiry! - Date.now() + 2000))
          try {
            const decision = onEvent?.(e)
            if (e.event === 'claimed') {
              if (decision === 'interrupt') void worker.terminate()
              else worker.postMessage(e.job)
            }
          } catch {
            error = Error('Worker observer failed.')
            void worker.terminate()
          }
        })
        worker.once('error', (e) => {
          error = e instanceof Error ? e : new Error('Worker failed.')
        })
        worker.once('exit', resolve)
      })
      clearTimeout(timer)
      active.delete(worker)
      if (!status) return
      if (++failures > 3) throw error || Error('Worker restart budget exhausted. Pending jobs are durable.')
    }
  }
  try {
    await Promise.all(Array.from({ length: workers }, slot))
  } finally {
    stopping = true
    await Promise.all([...active].map((w) => w.terminate()))
  }
  return { failures }
}
