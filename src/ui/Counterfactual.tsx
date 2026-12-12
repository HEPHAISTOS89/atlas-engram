import { useState } from 'react'
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileMinus2,
  History,
  RotateCcw,
  Users,
} from 'lucide-react'
import { dateText, today, unique } from '../engine/model.ts'
import { affected, evaluate, present, supported } from '../engine/evidence.ts'
import type { Evaluation, Finding } from '../engine/model.ts'
import { IconButton, State } from './common.tsx'
import { FaultLab, TeamLab, SideBySide } from './Experiments.tsx'
import { inExperiment } from '../engine/experiments.ts'
import { useWork } from './workspace.ts'

function milestones(e: Evaluation) {
  const events = unique(e.docs.map((d) => d.known)).sort()
  if (!events.length) return [today()]
  const first = new Date(events[0])
  first.setUTCDate(first.getUTCDate() - 1)
  return first.getUTCFullYear() > 0 ? [first.toISOString().slice(0, 10), ...events] : events
}
export function Timeline() {
  const { e, scope, edit, go, tab } = useWork()
  const dates = milestones(e),
    current = scope.known || today()
  const pos = Math.max(
    0,
    dates.findLastIndex((d) => d <= current),
  )
  const prev = scope.known ? dates.findLast((d) => d < current) : dates[pos - 1],
    next = dates.find((d) => d > current)
  return (
    <div className="timeline">
      <button className="at-date" onClick={() => go('time')}>
        <History />
        <span>
          <small>Known by</small>
          <b>{scope.known ? dateText(current) : 'Today'}</b>
        </span>
      </button>
      <div className="track">
        <IconButton label="Previous disclosure" disabled={!prev} onClick={() => edit({ known: prev })}>
          <ChevronLeft />
        </IconButton>
        <div className="slider">
          <div className="ticks" aria-hidden="true">
            {dates.map((d, i) => (
              <i
                className={(i <= pos ? 'past ' : '') + (i === pos ? 'current' : '')}
                key={d}
                style={{ left: (i / Math.max(1, dates.length - 1)) * 100 + '%' }}
              />
            ))}
          </div>
          <input
            aria-label="Known by disclosure"
            title="Step through disclosures"
            type="range"
            min="0"
            max={dates.length - 1}
            step={1}
            value={pos}
            aria-valuetext={dateText(current)}
            onChange={(ev) => edit({ known: dates[+ev.target.value] })}
            disabled={dates.length <= 1}
          />
          <div className="tick-labels">
            <span>{dateText(dates[0])}</span>
            <span>{dateText(dates.at(-1)!)}</span>
          </div>
        </div>
        <IconButton label="Next disclosure" disabled={!next} onClick={() => edit({ known: next })}>
          <ChevronRight />
        </IconButton>
      </div>
      <button
        className="bare live"
        onClick={() => {
          if (scope.known || scope.valid) edit({ known: '', valid: '' })
          else go('time')
        }}
      >
        {scope.known || scope.valid ? (
          <>
            <RotateCcw />
            Today
          </>
        ) : tab === 'time' ? (
          e.available.length + ' in scope'
        ) : (
          <>
            <Clock3 />
            Both dates
          </>
        )}
      </button>
    </div>
  )
}

function Delta({ before, after }: { before: Evaluation; after: Evaluation }) {
  const { select, focus } = useWork()
  const all = affected(before, after)
  const changes = all.sort(
    (a, b) =>
      Number(b.id === focus) - Number(a.id === focus) ||
      Number(b.id.startsWith('r:')) - Number(a.id.startsWith('r:')),
  )
  if (!all.length) return <p className="muted">No finding changed value or status.</p>
  const name = (n?: Finding) => (n ? present(n, true) : 'Absent')
  return (
    <div className="delta">
      <h3>Changed findings · {changes.length}</h3>
      {changes.slice(0, 18).map(({ before: a, after: b, id }) => (
        <button key={id} className="item" disabled={!b && !before.nodes.has(id)} onClick={() => select(id)}>
          <span className="item-label">
            {b?.label || a?.label}
            <small>
              {name(a)} → {name(b)}
            </small>
          </span>
          {b ? <State status={b.status} /> : <small>Absent</small>}
        </button>
      ))}
      {changes.length > 18 && <small>First 18 changes shown.</small>}
    </div>
  )
}

export function TimeMachine() {
  const { p, scope, edit, open, e, raw, restore, frozen, focus } = useWork()
  const current = e.nodes.get(focus)
  const todayView = evaluate(p, { ...scope, known: '', valid: '' })
  const dates = milestones(e)
  return (
    <div className="inset stack">
      <h2>Time machine</h2>
      <p className="muted">Set when the evidence applies and what was known. The map uses both dates.</p>
      <div className="split">
        <label>
          Valid on
          <input
            type="date"
            value={scope.valid || today()}
            onChange={(ev) => edit({ valid: ev.target.value })}
          />
        </label>
        <label>
          Known by
          <input
            type="date"
            value={scope.known || today()}
            onChange={(ev) => edit({ known: ev.target.value })}
          />
        </label>
      </div>
      <div className="reading">
        <div className="line">
          <b>{current?.label || 'Available evidence'}</b>
          <strong>{current ? present(current, true) : e.available.length + ' sources'}</strong>
        </div>
        <small>
          {e.available.length} of {p.docs.length} sources in scope
        </small>
      </div>
      <div className="line">
        <button className="btn" onClick={() => open('snapshot')}>
          <CalendarPlus />
          Save snapshot
        </button>
        <button className="text-link" onClick={() => restore()}>
          {frozen ? 'Leave snapshot' : 'Reset view'}
        </button>
      </div>
      <SideBySide />
      {!!raw.snapshots.length && (
        <div>
          <h3>Snapshots</h3>
          {raw.snapshots.map((s) => (
            <button className="item" key={s.id} onClick={() => restore(s)}>
              <span className="item-label">
                {s.title}
                <small>
                  Valid {s.scope.valid} · Known {s.scope.known}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {(scope.valid || scope.known) && (
        <details>
          <summary>Compare with today</summary>
          <Delta before={todayView} after={e} />
        </details>
      )}
      <div>
        <h3>Disclosure log</h3>
        <p className="context-note">Choose a date to move the knowledge cutoff.</p>
        {dates.toReversed().map((d) => {
          const docs = p.docs.filter((x) => x.known === d)
          return (
            <button
              className={'item ' + (d === scope.known ? 'current-event' : '')}
              key={d}
              onClick={() => edit({ known: d })}
            >
              <span className="item-label">
                {dateText(d)}
                <small>{docs.map((x) => x.title).join(' · ') || 'Before the first disclosure'}</small>
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </div>
  )
}

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((i) => i !== id) : [...list, id]
export function Stress() {
  const { scope, edit, e, base, stress, mode, focus, p, open, frozen } = useWork()
  const n = e.nodes.get(focus),
    previous = base.nodes.get(focus)
  const team = stress === 'people'
  const people = unique(base.available.flatMap((d) => d.owners))
  const [search, filter] = useState(''),
    [limit, more] = useState(32)
  const accepts = (x: string) => x.toLowerCase().includes(search.trim().toLowerCase())
  const names = people.filter(accepts)
  const before = supported(base),
    after = supported(e)
  const removed = base.available.filter((d) => e.state.get(d.id) !== 'Available')
  const relevant = previous?.sources || [focus]
  const docs = base.available
    .filter((d) => team || accepts(d.title))
    .toSorted((a, b) => Number(relevant.includes(b.id)) - Number(relevant.includes(a.id)))
  const kept = before.filter((a) => e.nodes.get(a.id)?.value != null)
  const pct = before.length ? (100 * kept.length) / before.length : 0
  const active = inExperiment(scope)
  return (
    <div className="inset stack">
      <div className="mini-tabs stretch">
        <button
          aria-pressed={!team}
          onClick={() => {
            filter('')
            more(32)
            mode('documents')
          }}
        >
          <FileMinus2 />
          Evidence
        </button>
        <button
          aria-pressed={team}
          onClick={() => {
            filter('')
            more(32)
            mode('people')
          }}
        >
          <Users />
          Staff loss
        </button>
      </div>
      <div>
        <h2>{team ? 'Institutional amnesia' : 'Break the conclusion'}</h2>
        <p className="context-note">
          {team
            ? 'Remove a custodian. A source is lost only when all of its custodians leave. Shared records stay.'
            : 'Withhold a source to see what stops being supportable. Nothing is deleted.'}
        </p>
      </div>
      <div className="reading impact" aria-live="polite">
        <div className="line">
          <b>{previous ? 'Testing: ' + previous.label : 'Evidence retained'}</b>
          <strong className={n?.value == null && previous ? 'risk' : ''}>
            {previous
              ? n
                ? present(n, true)
                : 'Unknown'
              : e.available.length + ' / ' + base.available.length}
          </strong>
        </div>
        <div className="coverage">
          <i style={{ width: pct + '%' }} />
        </div>
        <div className="line">
          <span>
            {kept.length} of {before.length} findings retained
          </span>
          <span>
            {removed.length} {removed.length === 1 ? 'source' : 'sources'} lost
          </span>
        </div>
        {after.length > kept.length && (
          <small>
            {after.length - kept.length} newly unblocked. Hiding a conflict is not verification.
          </small>
        )}
      </div>
      <div>
        <div className="line">
          <h3>{team ? 'Simulate departure' : 'Withhold sources'}</h3>
          <button
            className="text-link"
            disabled={!active}
            onClick={() => edit({ absent: [], excluded: [], intervention: undefined, handoffs: undefined })}
          >
            <RotateCcw />
            Restore all
          </button>
        </div>
        {team ? <TeamLab /> : <FaultLab key={focus + scope.known + scope.valid} />}
        {(team ? people.length : base.available.length) > 32 && (
          <label className="directory-search">
            {team ? 'Find a custodian' : 'Find a record'} · {team ? people.length : base.available.length}
            <input
              type="search"
              value={search}
              onChange={(ev) => {
                filter(ev.target.value)
                more(32)
              }}
            />
          </label>
        )}
        {team ? (
          <>
            {!people.length && (
              <p className="muted">
                No named custodians. Add names when importing a source to model its loss.
              </p>
            )}
            {names.slice(0, limit).map((person) => {
              const owned = base.available.filter((d) => d.owners.includes(person))
              return (
                <label className="check-row" key={person}>
                  <input
                    type="checkbox"
                    checked={scope.absent.includes(person)}
                    onChange={() => edit({ absent: toggle(scope.absent, person) })}
                  />
                  <span>
                    {person}
                    <small>
                      {owned.length} {owned.length === 1 ? 'record' : 'records'} ·{' '}
                      {owned.filter((d) => d.owners.length === 1).length} held alone
                    </small>
                  </span>
                </label>
              )
            })}
            {p.origin !== 'Imported' && (
              <p className="context-note">Sample custodian names and assignments are fictional.</p>
            )}
            {!people.length && !frozen && (
              <button className="text-link" onClick={() => open('import')}>
                Add source
              </button>
            )}
          </>
        ) : (
          <>
            {!docs.length && <p>No available sources on these dates.</p>}
            {docs.slice(0, limit).map((d) => (
              <label className="check-row" key={d.id}>
                <input
                  type="checkbox"
                  checked={scope.excluded.includes(d.id)}
                  onChange={() => edit({ excluded: toggle(scope.excluded, d.id) })}
                />
                <span>
                  {d.title}
                  <small>
                    {relevant.includes(d.id) ? 'In this trace · ' : ''}
                    {e.state.get(d.id)}
                  </small>
                </span>
              </label>
            ))}
          </>
        )}
        {(team ? names.length : docs.length) > limit && (
          <button className="text-link" onClick={() => more(limit + 32)}>
            Show more
          </button>
        )}
        {team && !!people.length && !names.length && <p>No matching custodian.</p>}
      </div>
      {active && <Delta before={base} after={e} />}
    </div>
  )
}
