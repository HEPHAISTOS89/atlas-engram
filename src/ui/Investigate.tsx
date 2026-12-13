import { exampleQuestion } from './cases.ts'
import { Activity, useSmallReader } from './Activity.tsx'
import { findRelated } from '../neural/index.ts'
import { temporalQuestion } from '../engine/analysis/paths.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  BrainCircuit,
  ChevronRight,
  Download,
  History,
  LoaderCircle,
  Play,
  RotateCcw,
  FileText,
  PencilLine,
  HardDrive,
} from 'lucide-react'
import { clip, dateText, unique, uid, frame, rewind } from '../engine/model.ts'
import { retain } from '../engine/proofs.ts'
import { startInquiry } from './runtime.ts'
import { Foil } from './Casebook.tsx'
import { ProofDeck } from './ProofDeck.tsx'
import { ChallengeLinks, ownershipReport } from './Findings.tsx'
import { GrowthComparison } from './GrowthComparison.tsx'
import './inquiry.css'
import './studio.css'
import type { Evaluation, Run, Trace, Scope } from '../engine/model.ts'
import { runState } from '../engine/investigate.ts'
import { ErrorNote, Excerpts, Item, State } from './common.tsx'
import { download, checkpoint, unfinished, dismiss, type Pending } from './storage.ts'
import { errorText, useWork } from './workspace.ts'

const timing = (ms: number) =>
  ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms < 0.01 ? '<0.01 ms' : ms.toFixed(2) + ' ms'
function saveReport(e: Evaluation, r: Run) {
  const lines = [
    'Tracefold',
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
  download('Tracefold-' + r.at.slice(0, 10) + '.txt', lines.join('\n'))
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

function ScopeReader() {
  const { e, go, showSource, open, frozen } = useWork()
  const recent = e.available.toSorted((a, b) => b.known.localeCompare(a.known)).slice(0, 5)
  return (
    <section className="inquiry-scope">
      <div className="line">
        <h3>Evidence in scope</h3>
        <button className="text-link" onClick={() => go('sources')}>
          View sources <ArrowUpRight />
        </button>
      </div>
      {!recent.length && (
        <p>
          {e.docs.length
            ? 'No source is available at these dates and settings. Review the scope before asking a question.'
            : 'Add a source before beginning an investigation.'}
        </p>
      )}
      {!e.docs.length && !frozen && (
        <button className="btn" onClick={() => open('import')}>
          Import a document
        </button>
      )}
      {recent.map((d) => (
        <button key={d.id} className="item" onClick={() => showSource(d.id)}>
          <FileText />
          <span className="item-label">
            {d.title}
            <small>
              {d.origin} · Known {dateText(d.known)}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      <details>
        <summary>How it works</summary>
        <p>
          The planner checks dates, retrieves relevant records and verifies calculations against the cited
          inputs. Two reviewers test earlier dates and missing sources.
        </p>
        <p>
          Each run saves a snapshot of its evidence. Your documents and questions are processed in this
          browser.
        </p>
      </details>
    </section>
  )
}
// A completed comparison refers to two saved executions, never a predicted
// answer. Render one evidence scope at a time: no earlier view gets future text.
function RunSwitch({
  original,
  tested,
  current,
  show,
}: {
  original: Run
  tested: Run
  current: string
  show: (r: Run) => void
}) {
  const cuts = tested.scope.excluded.filter((id) => !original.scope.excluded.includes(id))
  const label = cuts.length
    ? 'Without ' + cuts.length + (cuts.length === 1 ? ' source' : ' sources')
    : 'By ' + tested.scope.known
  const finding = (r: Run) => r.status === 'Derived' || r.status === 'Reported'
  const evidenceDelta = tested.cited.length - original.cited.length
  const impact =
    finding(original) && !finding(tested)
      ? 'Answer no longer supported'
      : original.answer !== tested.answer || original.status !== tested.status
        ? 'Answer changes'
        : 'Same answer'
  return (
    <div className="run-switch" role="group" aria-label="Compare investigations">
      <div>
        {[original, tested].map((run, i) => (
          <button
            key={run.id}
            type="button"
            aria-pressed={current === run.id}
            onClick={() => {
              if (current !== run.id) show(run)
            }}
          >
            {i === 0 ? 'Original' : label}
          </button>
        ))}
      </div>
      <span role="status">
        <span className="sr-only">{current === original.id ? 'Original. ' : label + '. '}</span>
        {current === original.id ? (
          original.cited.length + ' original ' + (original.cited.length === 1 ? 'citation' : 'citations')
        ) : cuts.length && evidenceDelta !== 0 ? (
          <>
            <span className="sr-only">{impact}. </span>
            {original.cited.length} → {tested.cited.length} citations
          </>
        ) : (
          impact
        )}
      </span>
    </div>
  )
}

// Change type scale only. Preserve the original answer including currency.
function AnswerText({ run }: { run: Run }) {
  const cell =
    run.status === 'Derived' &&
    run.steps.some((s) => s.actor === 'Independent ownership audit') &&
    run.answer.match(/^(.+: )((?:USD|CAD|GBP|EUR) [-0-9,.]+)$/)
  return cell ? (
    <>
      <span className="amount-name">{cell[1]}</span>
      <span className="amount-display">{cell[2]}</span>
    </>
  ) : (
    run.answer
  )
}

function Notes({ compact, children }: { compact: boolean; children: ReactNode }) {
  if (!compact) return <>{children}</>
  return (
    <details className="run-notes">
      <summary>Sources &amp; analysis</summary>
      <div className="stack">{children}</div>
    </details>
  )
}

function FindingHead({ run, withdrawn }: { run: Run; withdrawn: boolean }) {
  const path = ownershipReport(run)
  const { e } = useWork()
  const cut = run.scope.excluded.length === 1 ? run.scope.excluded[0] : undefined
  const missing = cut && e.state.get(cut) === 'Withheld' ? e.byId.get(cut)?.title : undefined
  return (
    <div className={'finding-head' + (path ? ' print-ledger' : withdrawn ? ' print-break' : '')}>
      {path && <Foil />}
      <div className="line answer-meta">
        <State status={run.status} />
        {!!run.cited.length && (
          <small>
            {run.cited.length} cited {run.cited.length === 1 ? 'entry' : 'entries'}
          </small>
        )}
        <small>{dateText(run.at)} UTC</small>
      </div>
      <h3 aria-live="polite" aria-atomic="true">
        <AnswerText run={run} />
      </h3>
      {path && <ProofDeck run={run} />}
      {withdrawn && (
        <div className="broken-thread">
          <i />
          {missing ? (
            <span className="missing-source">{missing} withheld</span>
          ) : (
            <span aria-hidden="true">×</span>
          )}
          <i />
        </div>
      )}
      {run.formula && <p className="expression">{run.formula}</p>}
    </div>
  )
}

export function Investigate({ demo = false }: { demo?: boolean }) {
  const { p, raw, e, scope, edit, frozen, commit, inspect, showSource, restore, testClaim } = useWork()
  const [query, set] = useState(
    demo ? exampleQuestion : raw.runs[0]?.question || p.question || p.tips[0] || '',
  )
  // After a countercheck, the most recent run can be for an excluded source.
  // On return match the question to the current scope, never show stale evidence.
  const [id, choose] = useState(() => {
      const last = raw.runs[0]
      if (!last?.scope.excluded.length || runState(e, last) === 'Current') return last?.id || ''
      return (
        raw.runs.find((x) => x.question === last.question && runState(e, x) === 'Current')?.id || last.id
      )
    }),
    [busy, wait] = useState(false),
    [error, report] = useState('')
  const [jobs, pending] = useState<Pending[]>([])
  const [encoding, encoded] = useState<[number, number]>()
  const [steps, trace] = useState<Trace[]>([])
  const worker = useRef<ReturnType<typeof startInquiry> | null>(null)
  const [dispatched, dispatch] = useState(false)
  const startId = useRef<string | null>(null)
  const [pendingId, queueId] = useState('')
  const [pair, compare] = useState<[string, string]>()
  const small = useSmallReader()
  const selectedRun = raw.runs.find((item) => item.id === id)
  const [original, tested] = pair?.map((key) => raw.runs.find((item) => item.id === key)) ?? []
  // Reset view may have restored the baseline externally. Don't offer to
  // restore an excluded run if the other half already fits the current view.
  const r =
    original &&
    tested &&
    selectedRun === tested &&
    runState(e, tested) !== 'Current' &&
    runState(e, original) === 'Current'
      ? original
      : selectedRun
  const state = r && runState(e, r)
  const editing = !!r && r.question !== query.trim()
  const visible = r && state === 'Current' && !busy && !editing ? r : undefined
  // Printed table headings and OCR fragments are not questions. Use
  // curated prompts only, never paste the first three labels into the UI.
  const suggestions = unique([p.question, ...p.tips])
    .filter((q) => q && q !== query.trim())
    .slice(0, 4)
  useEffect(() => {
    let alive = true
    if (demo && p.id === 'tideglass') void run(scope, exampleQuestion)
    unfinished(p.id)
      .then((list) => {
        if (alive) pending(list.filter((item) => item.id !== startId.current))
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
  async function run(used: Scope = scope, asked = query.trim(), resume?: Pending, baseline?: Run) {
    if (!asked || busy) return
    report('')
    trace([])
    dispatch(false)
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
    startId.current = item.id
    queueId(item.id)
    const task = startInquiry(
      origin,
      item.scope,
      asked,
      (s) => {
        encoded(undefined)
        trace((prev) => [...prev, s])
      },
      (n, m) => encoded([n, m]),
      () => dispatch(true),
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
      await commit(retain(raw, { ...result, id: item.id }, !frozen && !resume && !baseline))
      pending((prev) => prev.filter((x) => x.id !== item.id))
      const lens = temporalQuestion(used, asked)
      // Commit the scope change only after the alternate run was saved.
      // Cancellation and storage failure must leave the prior answer usable.
      if (baseline) {
        compare([baseline.id, item.id])
        edit(result.scope)
      } else {
        compare(undefined)
        if (lens.requested) edit(lens.scope)
      }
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
    run(next, r.question, undefined, r)
    document.querySelector('.investigation .scroll-area')?.scrollTo(0, 0)
    if (window.innerWidth < 851) window.scrollTo(0, 0)
  }
  const log =
    busy || visible ? (
      <Activity
        key={busy ? pendingId : visible!.id}
        run={visible}
        replay={(s) => {
          if (visible) replay(visible, s)
        }}
        steps={busy ? steps : visible!.steps}
        elapsed={visible?.elapsed}
        dispatched={busy && dispatched}
      />
    ) : null
  return (
    <div className={'investigation' + (visible ? ' has-result' : '')}>
      <div className="scroll-area">
        <div className="inset stack">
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
            <div className="question-line">
              <h2>
                <label htmlFor="inquiry">
                  Question <PencilLine />
                </label>
              </h2>
              <small>
                {e.available.length} of {e.docs.length} {e.docs.length === 1 ? 'source' : 'sources'} in
                scope
              </small>
            </div>
            <textarea
              id="inquiry"
              aria-label="Investigation question"
              readOnly={busy}
              rows={2}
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
              <small className="local-inquiry">
                <HardDrive />
                {p.id === 'tideglass' ? 'Synthetic case · On this device' : 'On this device'}
              </small>
              {busy && (
                <button className="text-link" type="button" onClick={() => worker.current?.cancel()}>
                  Cancel
                </button>
              )}
              <button
                className="btn primary"
                aria-label={visible ? 'Run investigation' : undefined}
                title={visible ? 'Run investigation again' : undefined}
                disabled={busy || !query.trim()}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    Running…
                  </>
                ) : visible ? (
                  <RotateCcw />
                ) : (
                  <>
                    <Play /> Run investigation
                  </>
                )}
              </button>
            </div>
          </form>
          <ErrorNote value={error} />
          {visible && original && tested && pair?.includes(visible.id) && (
            <RunSwitch
              original={original}
              tested={tested}
              current={visible.id}
              show={(target) => {
                edit(target.scope)
                choose(target.id)
              }}
            />
          )}
          {small && log && (
            <details className="phone-log">
              <summary>Activity · {busy ? steps.length + ' steps' : timing(visible!.elapsed)}</summary>
              {log}
            </details>
          )}
          {busy && (
            <section className="live-work" aria-label="Live investigation">
              <p role="status" className="inquiry-progress">
                <span className="fold-pulse" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {encoding
                  ? (encoding[0] <= 0 ? 'Reading passages · ' : 'Encoding passages · ') +
                    Math.abs(encoding[0]) +
                    ' / ' +
                    encoding[1]
                  : steps.length
                    ? steps.filter((s) => s.actor === 'Historian' || s.actor === 'Skeptic').length === 2
                      ? 'Finishing review…'
                      : dispatched
                        ? 'Checking alternate scenarios…'
                        : 'Checking evidence…'
                    : 'Searching sources…'}
              </p>
              {encoding && encoding[1] > 0 && (
                <progress
                  max={encoding[1]}
                  value={Math.abs(encoding[0])}
                  aria-label="Current passage batch"
                />
              )}
              {steps.length > 0 && (
                <div className="live-records">
                  {steps
                    .slice(-3)
                    .reverse()
                    .map((item, i) => (
                      <div className="record-event" key={steps.length - i}>
                        <span>{String(steps.length - i).padStart(2, '0')}</span>
                        <div>
                          <b>{item.actor}</b>
                          <p>{item.detail}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </section>
          )}
          {visible ? (
            <section className="answer stack" key={visible.id}>
              <FindingHead
                run={visible}
                withdrawn={
                  visible === tested &&
                  visible.status === 'Unknown' &&
                  (original?.status === 'Reported' || original?.status === 'Derived')
                }
              />
              {ownershipReport(visible) && (
                <ChallengeLinks run={visible} replay={(next) => replay(visible, next)} />
              )}
              {visible.hypothesis && (
                <button className="text-link" onClick={() => testClaim(visible.hypothesis!.claim)}>
                  Recheck hypothesis <ArrowUpRight />
                </button>
              )}
              <Leads run={visible} />
              <GrowthComparison run={visible} key={'chart:' + visible.id} />
              {!ownershipReport(visible) && (
                <ChallengeLinks run={visible} replay={(next) => replay(visible, next)} />
              )}
              <Notes compact={ownershipReport(visible) || (visible.status === 'Unknown' && !!pair)}>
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
                      BM25, concept matches and linked evidence. Missed passages are re-ranked by term
                      coverage. Exact labels and local embeddings contribute when available.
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
              </Notes>
            </section>
          ) : editing && r && !busy ? (
            <button className="text-link draft-return" onClick={() => set(r.question)}>
              <History />
              Return to saved question
            </button>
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
            <details className="examples" open={!visible || undefined}>
              <summary>Suggested questions</summary>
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
            </details>
          )}
        </div>
      </div>
      <aside className="inspector">
        <div className="inset stack">
          {log ? !small && log : <ScopeReader />}
          {!!raw.runs.length && (
            <details className="journal">
              <summary>
                <h3>Investigation history · {raw.runs.length}</h3>
              </summary>
              {raw.runs.map((run) => (
                <button
                  className={'item ' + (run.id === r?.id && !editing ? 'current-event' : '')}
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
                      {pair?.[0] === run.id ? 'Original · ' : pair?.[1] === run.id ? 'Countercheck · ' : ''}
                      {runState(e, run)} · {dateText(run.at)}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </details>
          )}
        </div>
      </aside>
    </div>
  )
}
