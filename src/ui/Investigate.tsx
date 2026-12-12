import { findRelated } from '../neural/index.ts'
import { temporalQuestion } from '../engine/analysis/paths.ts'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronRight,
  Download,
  History,
  LoaderCircle,
  Play,
  ScanSearch,
} from 'lucide-react'
import { clip, dateText, unique, uid, frame, rewind } from '../engine/model.ts'
import { retain } from '../engine/proofs.ts'
import { startInquiry } from './runtime.ts'
import { ChallengeLinks, StatementList } from './Findings.tsx'
import type { Evaluation, Run, Trace, Scope } from '../engine/model.ts'
import { runState } from '../engine/investigate.ts'
import { ErrorNote, Excerpts, Item, State } from './common.tsx'
import { download, checkpoint, unfinished, dismiss, type Pending } from './storage.ts'
import { errorText, useWork } from './workspace.ts'

const timing = (ms: number) => (ms < 0.01 ? '<0.01 ms' : ms.toFixed(2) + ' ms')
function saveReport(e: Evaluation, r: Run) {
  const lines = [
    'ATLAS × ENGRAM',
    '',
    r.question,
    '',
    r.status + ' · ' + r.answer,
    r.formula || '',
    'Run ' + r.id + ' · ' + r.at,
    'Valid on ' + r.scope.valid + ' · Known by ' + r.scope.known,
    'Withheld: ' + (r.scope.excluded.map((id) => e.byId.get(id)?.title).join(', ') || 'None'),
    'Simulated departures: ' + (r.scope.absent.join(', ') || 'None'),
    '',
    'Recorded by: ' + (r.scope.recorded || 'all arrivals'),
    'What-if controls: ' +
      JSON.stringify({ assumption: r.scope.intervention, transfers: r.scope.handoffs }),
    ...(r.report || []).map((s) => {
      const refs = s.refs
        .map((ref) => r.cited.findIndex((c) => c.doc === ref.doc && c.index === ref.index) + 1)
        .filter(Boolean)
      return s.title + ' · ' + s.kind + ' · ' + s.body + ' ' + refs.map((n) => '[' + n + ']').join(' ')
    }),
    ...(r.leads || []).map(
      (lead) =>
        'Reader suggestion (unverified): ' +
        e.byId.get(lead.doc)!.entries[lead.index].quote.slice(lead.from, lead.to) +
        ' [' +
        (1 + r.cited.findIndex((v) => v.doc === lead.doc && v.index === lead.index)) +
        ']',
    ),
    'Excerpts (up to 40)',
    ...r.cited.map(({ doc, index }, i) => {
      const d = e.byId.get(doc)!,
        entry = d.entries[index]
      return [
        '[' + (i + 1) + '] ' + d.title + ' · ' + d.origin + ' · ' + entry.locator,
        'Valid ' + d.valid + ' · Known ' + d.known,
        entry.quote,
        d.url || '',
      ].join('\n')
    }),
    '',
    'Local activity · ' + timing(r.elapsed),
    ...r.steps.map((s) => s.actor + ' · ' + timing(s.ms) + ' · ' + s.detail),
    '',
    'Reported values are not independently verified. Similarity is not evidence of truth.',
  ]
  download('Atlas-' + r.at.slice(0, 10) + '.txt', lines.join('\n'))
}
function Semantic({ run }: { run: Run }) {
  const { p, scope, e, inspect } = useWork()
  const [pending, set] = useState(false),
    [error, report] = useState('')
  const [matches, show] = useState<{ id: string; score: number }[]>(),
    [elapsed, time] = useState(0)
  async function search() {
    set(true)
    report('')
    const start = performance.now()
    try {
      show((await findRelated(p, scope, run.question)).slice(0, 6))
      time(performance.now() - start)
    } catch (err) {
      report('Local model: ' + errorText(err))
    } finally {
      set(false)
    }
  }
  return (
    <section className="related">
      <div className="line">
        <h3>Semantic search</h3>
        {!matches ? (
          <button className="btn" disabled={pending} onClick={search}>
            {pending ? <LoaderCircle className="spin" /> : <BrainCircuit />}
            {pending ? 'Encoding…' : 'Find related'}
          </button>
        ) : (
          <small>{timing(elapsed)}</small>
        )}
      </div>
      <p className="context-note">
        Local MiniLM · Up to 128 observations. English similarity scores are not confidence or proof.
      </p>
      <ErrorNote value={error} />
      {matches?.map(({ id, score }) => (
        <Item key={id} e={e} id={id} open={inspect} after={'Cosine similarity ' + score.toFixed(3)} />
      ))}
      {matches && !matches.length && <p>No positive matches in scope.</p>}
    </section>
  )
}

function Leads({ run }: { run: Run }) {
  const { e, showSource } = useWork()
  if (!run.leads?.length) return null
  return (
    <section className="proposal">
      <h4>Suggested answer · unverified</h4>
      {run.leads.slice(0, 2).map((r, i) => {
        const d = e.byId.get(r.doc),
          entry = d?.entries[r.index]
        if (!d || !entry || e.state.get(r.doc) !== 'Available') return null
        return (
          <button type="button" key={i} onClick={() => showSource(r.doc, r.index)}>
            <strong>{entry.quote.slice(r.from, r.to)}</strong>
            <small>
              {d.title} · {entry.locator} <ArrowUpRight />
            </small>
          </button>
        )
      })}
      <p>
        The local reader selected these words verbatim. Open the passage to check its meaning, or test a
        claim in Sources → Conflicts.
      </p>
    </section>
  )
}

function Activity({ steps, elapsed }: { steps: Trace[]; elapsed?: number }) {
  return (
    <div>
      <div className="line">
        <h3>Activity trace</h3>
        {elapsed != null && <small>{timing(elapsed)} total</small>}
      </div>
      <ol className="activity">
        {steps.map((s, i) => (
          <li key={s.actor + i}>
            <span>{i + 1}</span>
            <div>
              <div className="line">
                <b>{s.actor}</b>
                <small>{timing(s.ms)}</small>
              </div>
              <p>{s.detail}</p>
              {!!s.files?.length && (
                <details className="trace-files">
                  <summary>Sample of available sources</summary>
                  {s.files.map((name, j) => (
                    <small key={j}>{name}</small>
                  ))}
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
      <small>Local elapsed time before saving. Parallel reviews can overlap.</small>
    </div>
  )
}
export function Investigate() {
  const { p, raw, e, scope, edit, frozen, commit, inspect, showSource, restore, testClaim } = useWork()
  const [query, set] = useState(raw.runs[0]?.question || p.question || p.tips[0] || '')
  const [id, choose] = useState(raw.runs[0]?.id || ''),
    [busy, wait] = useState(false),
    [error, report] = useState('')
  const [jobs, pending] = useState<Pending[]>([])
  const [encoding, encoded] = useState<[number, number]>()
  const [steps, trace] = useState<Trace[]>([])
  const worker = useRef<ReturnType<typeof startInquiry> | null>(null)
  const r = raw.runs.find((item) => item.id === id)
  const state = r && runState(e, r)
  const visible = r && state === 'Current' && !busy ? r : undefined
  const suggestions = unique([
    p.question,
    ...p.tips,
    ...[...e.nodes.values()]
      .filter((n) => n.id.startsWith('f:'))
      .slice(0, 3)
      .map((n) => n.label),
  ])
    .filter(Boolean)
    .slice(0, 5)
  useEffect(() => {
    let alive = true
    unfinished(p.id)
      .then((list) => {
        if (alive) pending(list)
      })
      .catch(() => {})
    return () => {
      alive = false
      worker.current?.cancel()
      worker.current = null
    }
  }, [p.id])
  async function discard(job: Pending) {
    try {
      await dismiss(job.id)
      pending((prev) => prev.filter((x) => x.id !== job.id))
    } catch (err) {
      report(errorText(err))
    }
  }
  async function run(used: Scope = scope, asked = query.trim(), resume?: Pending) {
    if (!asked || busy) return
    report('')
    trace([])
    encoded(undefined)
    wait(true)
    const origin = resume ? rewind(raw, resume) : p
    const item: Pending = resume || {
      ...frame(origin, used),
      project: raw.id,
      id: uid(),
      at: new Date().toISOString(),
      question: asked,
    }
    const task = startInquiry(
      origin,
      item.scope,
      asked,
      (s) => {
        encoded(undefined)
        trace((prev) => [...prev, s])
      },
      (n, m) => encoded([n, m]),
    )
    worker.current = task
    const queued = checkpoint(item, raw.version)
      .then(() => true)
      .catch(() => false)
    try {
      const result = await task.promise
      if (worker.current !== task) return
      await queued
      if (worker.current !== task) return
      await commit(retain(raw, { ...result, id: item.id }, !frozen && !resume))
      pending((prev) => prev.filter((x) => x.id !== item.id))
      const lens = temporalQuestion(used, asked)
      if (lens.requested) edit(lens.scope)
      choose(item.id)
    } catch (err) {
      if (worker.current === task) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          await queued
          await discard(item)
        } else {
          report(errorText(err))
          if (await queued) pending(await unfinished(raw.id).catch(() => []))
        }
      }
    } finally {
      if (worker.current === task) {
        worker.current = null
        wait(false)
      }
    }
  }
  function replay(r: Run, next: Scope) {
    set(r.question)
    edit(next)
    run(next, r.question)
    document.querySelector('.investigation .scroll-area')?.scrollTo(0, 0)
    if (window.innerWidth < 851) window.scrollTo(0, 0)
  }
  return (
    <div className="investigation">
      <div className="scroll-area">
        <div className="inset stack">
          <div>
            <h2>Investigate</h2>
            <p className="context-note">
              Ask a question about the open archive. Each answer is tied to its evidence.
            </p>
          </div>
          {!busy &&
            jobs.map((job) => (
              <article className="resume-job" key={job.id}>
                <div>
                  <h3>Unfinished question</h3>
                  <p>{job.question}</p>
                  <small>Restart from the evidence saved on {dateText(job.at)}.</small>
                </div>
                <button
                  className="btn"
                  onClick={() => {
                    set(job.question)
                    restore(job)
                    run(job.scope, job.question, job)
                  }}
                >
                  Resume
                </button>
                <button className="text-link" onClick={() => discard(job)}>
                  Dismiss
                </button>
              </article>
            ))}
          <form
            className="composer"
            onSubmit={(ev) => {
              ev.preventDefault()
              run()
            }}
          >
            <textarea
              aria-label="Investigation question"
              rows={3}
              required
              maxLength={480}
              value={query}
              placeholder="Compare results over time or ask about a reported value…"
              onChange={(ev) => set(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) {
                  ev.preventDefault()
                  run()
                }
              }}
            />
            <div className="line">
              <small>On this device</small>
              {busy && (
                <button className="text-link" type="button" onClick={() => worker.current?.cancel()}>
                  Cancel
                </button>
              )}
              <button className="btn primary" disabled={busy || !query.trim()}>
                {busy ? <LoaderCircle className="spin" /> : <Play />}
                {busy ? 'Running…' : 'Run investigation'}
              </button>
            </div>
          </form>
          <ErrorNote value={error} />
          {busy && (
            <p role="status" className="inquiry-progress">
              {encoding
                ? (encoding[0] <= 0 ? 'Reading passages · ' : 'Encoding passages · ') +
                  Math.abs(encoding[0]) +
                  ' / ' +
                  encoding[1]
                : steps.length
                  ? steps.at(-1)?.actor + ' · ' + steps.at(-1)?.detail
                  : 'Searching evidence with the local encoder…'}
            </p>
          )}
          {visible ? (
            <section className="answer stack">
              <div className="line">
                <State status={visible.status} />
                <small>{dateText(visible.at)}</small>
              </div>
              <div>
                <p className="muted">{visible.question}</p>
                <h3>{visible.answer}</h3>
                {visible.formula && <p className="expression">{visible.formula}</p>}
              </div>
              {visible.hypothesis && (
                <button className="text-link" onClick={() => testClaim(visible.hypothesis!.claim)}>
                  Recheck hypothesis <ArrowUpRight />
                </button>
              )}
              <Leads run={visible} />
              <StatementList run={visible} />
              <ChallengeLinks run={visible} replay={(next) => replay(visible, next)} />
              {!!visible.selected.length && (
                <details>
                  <summary>Inspect the inputs</summary>
                  {unique(visible.selected).map((key) => (
                    <Item key={key} e={e} id={key} open={inspect} />
                  ))}
                </details>
              )}
              <div className="line">
                <small>
                  Valid {visible.scope.valid} · Known {visible.scope.known}
                </small>
                <button className="text-link" onClick={() => saveReport(e, visible)}>
                  <Download />
                  Report
                </button>
              </div>
              <Semantic key={visible.id} run={visible} />
              {!!visible.cited.length && (
                <div>
                  <h3>Cited entries · {visible.cited.length}</h3>
                  <Excerpts
                    e={e}
                    refs={visible.cited}
                    open={showSource}
                    query={visible.question}
                    limit={40}
                  />
                </div>
              )}
              {!!visible.results.length && (
                <details>
                  <summary>Ranking details</summary>
                  <p className="context-note">
                    Lexical BM25 · sparse concept cosine · one-hop dependency signal. The rank also accounts
                    for exact labels and local embedding similarity when available.
                  </p>
                  {visible.results.map((h) => (
                    <Item
                      e={e}
                      key={h.id}
                      id={h.id}
                      open={inspect}
                      after={
                        'Lexical ' +
                        h.lexical.toFixed(2) +
                        ' · Concept ' +
                        h.concept.toFixed(2) +
                        ' · Link ' +
                        h.link.toFixed(2) +
                        (h.neural == null ? '' : ' · MiniLM ' + h.neural.toFixed(2))
                      }
                    />
                  ))}
                </details>
              )}
            </section>
          ) : r && !busy ? (
            <div className="reading stack">
              <h3>{state}</h3>
              <p>
                The archived run used different evidence. Run again here, or restore its original dates and
                records to inspect the earlier answer.
              </p>
              <button className="btn" onClick={() => restore(r)}>
                <History />
                Restore run context
              </button>
              {r.hypothesis && (
                <button className="text-link" onClick={() => testClaim(r.hypothesis!.claim)}>
                  Check in this view <ArrowUpRight />
                </button>
              )}
            </div>
          ) : null}
          {!busy && !!suggestions.length && (
            <div className="examples">
              <h3>Try a question</h3>
              {suggestions.map((q) => (
                <button
                  className="item"
                  key={q}
                  onClick={() => {
                    set(q)
                    document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus()
                  }}
                >
                  <span className="item-label">{q}</span>
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <aside className="inspector">
        <div className="inset stack">
          {busy || visible ? (
            <Activity steps={busy ? steps : visible!.steps} elapsed={visible?.elapsed} />
          ) : (
            <>
              <ScanSearch className="big" />
              <h3>How it works</h3>
              <p>
                Local specialists plan the query, check dates, search, calculate and verify citations. The
                Skeptic and Historian test what changes if a source disappears or a disclosure has not yet
                arrived.
              </p>
              <p className="muted">
                Every run records real timing and a snapshot of the evidence in scope. Your documents and
                questions are processed locally.
              </p>
            </>
          )}
          {!!raw.runs.length && (
            <div>
              <h3>Investigation history · {raw.runs.length}</h3>
              {raw.runs.map((run) => (
                <button
                  className={'item ' + (run.id === id ? 'current-event' : '')}
                  key={run.id}
                  disabled={busy}
                  onClick={() => {
                    choose(run.id)
                    set(run.question)
                    document.querySelector('.investigation .scroll-area')?.scrollTo(0, 0)
                    if (window.innerWidth < 851) window.scrollTo(0, 0)
                  }}
                >
                  <span className="item-label">
                    {clip(run.question, 95)}
                    <small>
                      {run.hypothesis ? 'Hypothesis · ' : ''}
                      {runState(e, run)} · {dateText(run.at)}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}
