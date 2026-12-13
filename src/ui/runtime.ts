import { temporalQuestion } from '../engine/analysis/paths.ts'
// The controller owns cancellation, the encoder owns its cache, and the
// investigation worker owns its scope. No document is posted to a server.
import type { Project, Run, Scope, Trace } from '../engine/model.ts'
import { clearModel, findRelated } from '../neural/index.ts'
import type { Span } from '../neural/reader.ts'
import { readingJob } from './reading.ts'

export function startInquiry(
  p: Project,
  scope: Scope,
  question: string,
  progress: (step: Trace) => void,
  batch?: (done: number, total: number) => void,
  dispatch?: () => void,
) {
  let stopped = false
  let w: Worker | undefined, reader: Worker | undefined
  let timer: number | undefined, deadline: number | undefined
  let reject: (err: Error) => void
  const begin = performance.now()
  const promise = new Promise<Run>((resolve, fail) => {
    reject = fail
    timer = window.setTimeout(
      () => fail(Error('Time limit reached. Try a smaller collection or narrower question.')),
      120000,
    )
    async function launch() {
      let ranked: { id: string; score: number }[] = []
      const preliminary: Trace[] = []
      let cache = ''
      let message = 'Local MiniLM unavailable. Retried using the sparse index.'
      try {
        const lens = temporalQuestion(scope, question)
        ranked = await findRelated(p, lens.scope, lens.text, {
          notice: (step) => {
            if (!stopped) {
              preliminary.push(step)
              progress(step)
            }
          },
          batch: (n, total) => {
            if (!stopped) batch?.(n, total)
          },
          stats: (encoded, reused) => {
            cache = ' ' + encoded + ' encoded · ' + reused + ' cached.'
          },
        })
        message = ranked.length
          ? 'Local MiniLM returned ' + ranked.length + ' positive similarities for reranking.'
          : 'No positive similarity in scope. Continue with the sparse index.'
      } catch {
        /* Model assets may be unavailable offline on a first visit. */
      }
      if (stopped) return
      const embedding = {
        actor: 'Semantic scout',
        detail: message + cache,
        ms: Math.max(0, performance.now() - begin - (preliminary[0]?.ms || 0)),
      }
      progress(embedding)
      w = new Worker(new URL('./investigation.worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = ({
        data,
      }: {
        data: { run?: Run; step?: Trace; error?: string; dispatch?: boolean }
      }) => {
        if (stopped) return
        if (data.dispatch) dispatch?.()
        else if (data.step) progress(data.step)
        else if (data.run) {
          const r: Run = { ...data.run, steps: [...preliminary, embedding, ...data.run.steps] }
          w?.terminate()
          const finish = () => {
            if (!stopped) resolve({ ...r, elapsed: performance.now() - begin })
          }
          const task = readingJob(p, r)
          if (!task) return finish()
          const t = performance.now()
          const record = (detail: string, spans?: (Span | undefined)[]) => {
            if (stopped) return
            window.clearTimeout(deadline)
            if (spans?.length === task.items.length) {
              // A model cannot write a word of the answer. The coordinator
              // checks indices then lets the UI slice the original excerpt.
              r.leads = task.items
                .flatMap(({ ref, quote }, i) => {
                  const s = spans[i]
                  if (
                    !s ||
                    !Number.isFinite(s.margin) ||
                    s.margin < 2.5 ||
                    !Number.isInteger(s.from) ||
                    !Number.isInteger(s.to) ||
                    s.from < 0 ||
                    s.to > quote.length ||
                    s.from >= s.to
                  )
                    return []
                  return [{ ...ref, from: s.from, to: s.to, margin: s.margin }]
                })
                .sort((a, b) => b.margin - a.margin)
            }
            const step = {
              actor: 'Passage reader',
              ms: performance.now() - t,
              detail:
                detail + (r.leads ? ' ' + r.leads.length + ' possible spans, not verified answers.' : ''),
            }
            progress(step)
            r.steps.push(step)
            finish()
          }
          deadline = window.setTimeout(
            () => record('Local reader expired; kept the retrieved text.'),
            25000,
          )
          try {
            batch?.(0, task.items.length)
            reader = new Worker(new URL('../neural/reader.worker.ts', import.meta.url), { type: 'module' })
            reader.onmessage = ({ data }) => {
              if (data.progress) {
                if (!stopped) batch?.(-data.progress, task.items.length)
                return
              }
              if (data.error || data.spans?.length !== task.items.length)
                return record('Local reader unavailable; kept the retrieved text.')
              record(
                task.items.length + ' cited passages checked with a local extractive model.',
                data.spans,
              )
            }
            reader.onerror = (e) => {
              e.preventDefault()
              record('Local reader unavailable; kept the retrieved text.')
            }
            reader.postMessage({
              base: new URL('reader/', document.baseURI).href,
              question: task.question,
              quotes: task.items.map((i) => i.quote),
            })
          } catch {
            record('Local reader unavailable; kept the retrieved text.')
          }
        } else fail(Error(data.error || 'The local investigation stopped.'))
      }
      w.onerror = () => fail(Error('The local worker could not run. Retry or reload this page.'))
      w.onmessageerror = () =>
        fail(Error('The browser could not transfer the archive. Try a smaller collection.'))
      w.postMessage({ question, scope, project: { ...p, runs: [], snapshots: [] }, neural: ranked })
    }
    launch().catch(fail)
  }).finally(() => {
    stopped = true
    window.clearTimeout(timer)
    window.clearTimeout(deadline)
    w?.terminate()
    reader?.terminate()
  })
  return {
    promise,
    cancel() {
      if (stopped) return
      stopped = true
      w?.terminate()
      if (!w) clearModel()
      reject(new DOMException('Stopped', 'AbortError'))
    },
  }
}
