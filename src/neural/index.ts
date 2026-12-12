import type { Project, Scope, Trace } from '../engine/model.ts'

export type Observer = {
  notice: (step: Trace) => void
  batch: (done: number, total: number) => void
  stats: (encoded: number, reused: number) => void
}
type Ranked = { id: string; score: number }[]
let worker: Worker | null = null,
  serial = 0,
  idle: number | undefined
const requests = new Map<
  number,
  { resolve: (r: Ranked) => void; reject: (e: Error) => void; timeout: number; observer?: Observer }
>()
export function clearModel() {
  worker?.terminate()
  worker = null
  window.clearTimeout(idle)
  requests.forEach(({ reject, timeout }) => {
    window.clearTimeout(timeout)
    reject(new Error('Local encoder stopped.'))
  })
  requests.clear()
}
function initialize() {
  const w = new Worker(new URL('./worker.ts', import.meta.url), {
    type: 'module',
  })
  w.onmessage = ({ data }) => {
    const request = requests.get(data.key)
    if (!request) return
    if (data.notice) return request.observer?.notice(data.notice)
    if (data.batch) return request.observer?.batch(data.batch.done, data.batch.total)
    if (data.encoded != null) request.observer?.stats(data.encoded, data.reused)
    window.clearTimeout(request.timeout)
    requests.delete(data.key)
    if (data.error) request.reject(new Error(data.error))
    else request.resolve(data.ranked)
    if (!requests.size) idle = window.setTimeout(clearModel, 90_000)
  }
  w.onerror = clearModel
  return w
}
export async function findRelated(
  p: Project,
  scope: Scope,
  query: string,
  observer?: Observer,
): Promise<Ranked> {
  if (!query.trim()) return []
  if (requests.size >= 4) throw Error('Local encoder queue full.')
  window.clearTimeout(idle)
  const w = (worker ??= initialize())
  const key = ++serial
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(clearModel, 90_000)
    requests.set(key, { resolve, reject, timeout, observer })
    w.postMessage({
      key,
      project: { ...p, runs: [], snapshots: [] },
      scope,
      base: new URL('model/', document.baseURI).href,
      query,
    })
  })
}
