import { useEffect, useState } from 'react'
import {
  ChevronRight,
  Files,
  Search,
  Workflow,
  ListChecks,
  Split,
  FileSearch,
  LoaderCircle,
  GitPullRequest,
  CirclePlay,
  Pause,
  Play,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react'
import { useWork } from './workspace.ts'
import type { Trace, Scope, Run } from '../engine/model.ts'

const phases = {
  intake: ['Source scope', Files],
  search: ['Search', Search],
  analysis: ['Investigation', Workflow],
  audit: ['Verification', ListChecks],
  review: ['Counterchecks', Split],
  reader: ['Passage reader', FileSearch],
} as const
type Phase = keyof typeof phases
function phase(actor: string): Phase {
  if (/^(Archive filter|Time constraint)/.test(actor)) return 'intake'
  if (/^(Semantic scout|Planner$|Archivist|Indexer|Retriever)/.test(actor)) return 'search'
  if (/^(Verifier|Independent (?:ownership )?audit)/.test(actor)) return 'audit'
  if (/^(Skeptic|Historian)/.test(actor)) return 'review'
  if (actor === 'Passage reader') return 'reader'
  return 'analysis'
}
const duration = (ms: number) =>
  ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : ms < 0.01 ? '<0.01 ms' : Number(ms.toFixed(2)) + ' ms'
const reviewers = ['Skeptic', 'Historian']
function eventGroups(steps: Trace[]) {
  const groups: { key: Phase; events: Trace[] }[] = []
  for (const s of steps) {
    const key = phase(s.actor)
    if (groups.at(-1)?.key !== key) groups.push({ key, events: [] })
    groups.at(-1)!.events.push(s)
  }
  return groups
}

// Optional reading mode: inspect a recorded run at the reader's pace.
// No new jobs are created, and its controls are absent from the live feed.
function Playback({ steps, index, pick }: { steps: Trace[]; index: number; pick: (i: number) => void }) {
  const [playing, play] = useState(false)
  const step = steps[index]
  useEffect(() => {
    if (!playing) return
    if (index >= steps.length - 1) {
      play(false)
      return
    }
    const id = window.setTimeout(() => pick(index + 1), 2250)
    return () => window.clearTimeout(id)
  }, [index, playing, steps.length, pick])
  if (!step)
    return (
      <button
        className="text-link run-replay"
        onClick={() => {
          pick(0)
          play(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        }}
      >
        <CirclePlay /> Replay steps <span aria-hidden="true">{steps.length} events</span>
      </button>
    )
  return (
    <div className="playback" aria-label="Recorded activity">
      <div className="line">
        <small>
          Replay · {index + 1} of {steps.length}
        </small>
        <button
          className="text-link"
          onClick={() => {
            play(false)
            pick(-1)
          }}
        >
          Close replay
        </button>
      </div>
      <div key={index} className="replay-caption" role="status" aria-live={playing ? 'off' : 'polite'}>
        <small>{duration(step.ms)} · recorded</small>
        <b>{step.actor}</b>
        <p>{step.detail}</p>
      </div>
      <div className="line">
        <button
          className="text-link"
          onClick={() => {
            if (index === steps.length - 1) pick(0)
            play(!playing)
          }}
        >
          {playing ? <Pause /> : <Play />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          aria-label="Recorded step"
          aria-valuetext={String(index + 1) + ': ' + step.actor}
          type="range"
          min={1}
          max={steps.length}
          value={index + 1}
          onChange={(e) => {
            play(false)
            pick(Number(e.target.value) - 1)
          }}
        />
        <button
          className="icon"
          aria-label="Previous step"
          disabled={index === 0}
          onClick={() => {
            play(false)
            pick(index - 1)
          }}
        >
          <ArrowLeft />
        </button>
        <button
          className="icon"
          aria-label="Next step"
          disabled={index === steps.length - 1}
          onClick={() => {
            play(false)
            pick(index + 1)
          }}
        >
          <ArrowRight />
        </button>
      </div>
    </div>
  )
}
// One mark per event, in recorded order. Not a completion estimate.
function Spool({ steps, at }: { steps: Trace[]; at: number }) {
  return (
    <div className="event-spool" aria-hidden="true">
      {steps.map((step, i) => (
        <i
          key={i}
          data-start={(i > 0 && phase(step.actor) !== phase(steps[i - 1].actor)) || undefined}
          data-event={at === i ? 'reading' : at >= 0 && i > at ? 'next' : undefined}
        />
      ))}
    </div>
  )
}
// Each live line below is either a
// completed engine trace or the real dispatch notification from the worker.
export function Activity({
  steps,
  elapsed,
  dispatched,
  run,
  replay,
}: {
  steps: Trace[]
  elapsed?: number
  dispatched: boolean
  run?: Run
  replay: (s: Scope) => void
}) {
  const { showSource, e } = useWork()
  const [at, seek] = useState(-1)
  const groups = eventGroups(steps)
  if (dispatched && !groups.some((g) => g.key === 'review')) groups.push({ key: 'review', events: [] })
  const busy = elapsed == null
  const title = busy ? 'Working' : 'Activity'
  return (
    <section className="activity" aria-label="Investigation activity" aria-busy={busy}>
      <div className="line">
        <h3>{title}</h3>
        {busy && (
          <span className="live-step" aria-live="polite" key={steps.length}>
            {dispatched && !groups.at(-1)?.events.length
              ? 'Review in parallel'
              : steps.at(-1)?.actor || 'Preparing evidence'}
          </span>
        )}
        {!busy && <small>{duration(elapsed)} total</small>}
      </div>
      {(busy || at >= 0) && !!steps.length && steps.length <= 100 && <Spool steps={steps} at={at} />}
      {!busy && steps.length > 1 && <Playback steps={steps} index={at} pick={seek} />}
      {groups.map(({ key, events }, i) => {
        const [label, Icon] = phases[key]
        const paired = key === 'review'
        const jobs = paired ? reviewers : events.map((s) => s.actor)
        const handoff = paired && events.every((s) => s.channel === 'worker') && events.length === 2
        return (
          <details
            data-reading={(at >= 0 && events.includes(steps[at])) || undefined}
            data-live={(busy && i === groups.length - 1) || undefined}
            className={'phase' + (paired ? ' branches' : '')}
            key={key + i}
            open={paired || undefined}
          >
            <summary>
              <span className="phase-icon">
                <Icon aria-hidden="true" />
              </span>
              <strong>{label}</strong>
              <small>
                {paired
                  ? handoff
                    ? '2 workers'
                    : events.length + ' / 2'
                  : key === 'audit' && run?.cited.length
                    ? run.cited.length + (run.cited.length === 1 ? ' citation' : ' citations')
                    : events.length + (events.length === 1 ? ' step' : ' steps')}
              </small>
              <ChevronRight aria-hidden="true" />
            </summary>
            <div className="outcomes">
              {jobs.map((actor, j) => {
                const s = paired ? events.find((x) => x.actor === actor) : events[j]
                if (!s)
                  return busy && dispatched ? (
                    <span className="handing-off" key={actor}>
                      <LoaderCircle className="spin" />
                      {actor}
                    </span>
                  ) : null
                const scenario = paired
                  ? run?.challenges?.find(
                      (c) => c.kind === (actor === 'Skeptic' ? 'withdrawal' : 'chronology'),
                    )
                  : undefined
                const lost =
                  scenario?.scenario.excluded.filter((id) => !run?.scope.excluded.includes(id)) || []
                const row = (
                  <>
                    <b>{s.actor}</b>
                    <small>
                      {scenario?.effect
                        ? scenario.effect === 'blocked'
                          ? actor === 'Skeptic'
                            ? 'Needs source'
                            : 'Date sensitive'
                          : scenario.effect === 'answer'
                            ? 'Answer changes'
                            : 'Evidence changes'
                        : duration(s.ms)}
                    </small>
                  </>
                )
                const info = (
                  <>
                    <p>{s.detail}</p>
                    {paired && s.channel && (
                      <small>
                        {s.channel === 'worker' ? 'Separate worker' : 'Local fallback'} · replay checked ·{' '}
                        {duration(s.ms)}
                      </small>
                    )}
                    {scenario && (
                      <button
                        type="button"
                        className="text-link replay-case"
                        onClick={() => replay(scenario.scenario)}
                      >
                        {actor === 'Skeptic'
                          ? 'Test without ' +
                            (lost.length > 2
                              ? lost.length + ' sources'
                              : lost.map((id) => e.byId.get(id)?.title).join(' + '))
                          : 'Test on ' + scenario.scenario.known}
                        <ChevronRight />
                      </button>
                    )}
                    {s.actor === 'Verifier' && run && !!run.cited.length && (
                      <details className="trace-files">
                        <summary>Open evidence</summary>
                        {run.cited.map((ref, k) => {
                          const doc = e.byId.get(ref.doc)
                          if (!doc || e.state.get(doc.id) !== 'Available' || !doc.entries[ref.index])
                            return null
                          return (
                            <button
                              className="text-link trace-ref"
                              key={k}
                              onClick={() => showSource(doc.id, ref.index)}
                            >
                              [{k + 1}] {doc.title} · {doc.entries[ref.index].locator}
                            </button>
                          )
                        })}
                      </details>
                    )}
                    {!!s.files?.length && (
                      <details className="trace-files">
                        <summary>Sample of available sources</summary>
                        {s.files.map((name, k) => (
                          <small key={k}>{name}</small>
                        ))}
                      </details>
                    )}
                  </>
                )
                return paired ? (
                  <details
                    className="review-task"
                    key={actor}
                    data-event={steps[at] === s ? 'reading' : undefined}
                  >
                    <summary>
                      <GitPullRequest />
                      {row}
                      <ChevronRight />
                    </summary>
                    {info}
                  </details>
                ) : (
                  <div key={j} data-event={steps[at] === s ? 'reading' : undefined}>
                    <div className="line">{row}</div>
                    {info}
                  </div>
                )
              })}
            </div>
          </details>
        )
      })}
    </section>
  )
}

export function useSmallReader() {
  const [small, set] = useState(() => matchMedia('(max-width:850px)').matches)
  useEffect(() => {
    const media = matchMedia('(max-width:850px)')
    const change = () => set(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return small
}
