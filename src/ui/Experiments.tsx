import { navigate } from './storage.ts'
import { useMemo, useState } from 'react'
import { CalendarRange, FlaskConical, ArrowRight, RotateCcw, ShieldCheck, Scissors } from 'lucide-react'
import { comparableFields, cutSets, lossReport } from '../engine/experiments.ts'
import { evaluate, present } from '../engine/evidence.ts'
import { unique, today, type Intervention, type Project, type Evaluation } from '../engine/model.ts'
import { useWork } from './workspace.ts'
import { State } from './common.tsx'

export function FaultLab() {
  const { p, base, focus, edit, scope, e } = useWork()
  const options = useMemo(() => comparableFields(base, focus), [base, focus])
  const [key, choose] = useState(scope.intervention?.field || '')
  const [value, write] = useState<string>(scope.intervention?.value.toString() || '')
  const field = options.find((o) => o.id === key) || options[0]
  const [cuts, show] = useState<ReturnType<typeof cutSets>>()
  if (!field && !base.nodes.get(focus)?.refs.length && !base.nodes.get(focus)?.rule) return null
  const apply = (action: Intervention['action']) =>
    edit({ intervention: { field: field.id, action, value: Number(value) } })
  const bad =
    !field ||
    !value.trim() ||
    !Number.isFinite(Number(value)) ||
    Number(value) === field.value ||
    !!e.nodes.get(field.id)?.sources.every((id) => e.state.get(id) !== 'Available') ||
    !e.nodes.get(field.id)
  const modified = scope.intervention
  const removable = base.nodes.get(focus)?.value != null
  return (
    <div className="experiment">
      {removable && (
        <details
          onToggle={(ev) => {
            if (ev.currentTarget.open && !cuts) show(cutSets(p, base, focus))
          }}
        >
          <summary>
            <Scissors /> Find critical evidence
          </summary>
          <p>
            Test which sets of records could break this finding. Start from the current dates with no
            simulated losses.
          </p>
          {cuts?.map(({ cut, impact }) => (
            <button
              className="item"
              key={JSON.stringify(cut)}
              onClick={() =>
                edit({ excluded: cut, absent: [], handoffs: undefined, intervention: undefined })
              }
            >
              <span className="item-label">
                {cut.map((id) => base.byId.get(id)?.title).join(' + ')}
                <small>{impact} affected · Apply withdrawal</small>
              </span>
              <ArrowRight />
            </button>
          ))}
          {cuts?.length === 0 && <p>No change in the source sets tested.</p>}
          <small>Up to eight distinct witness sets, shortest first. Each result was replayed.</small>
        </details>
      )}
      {field && (
        <details open={modified ? true : undefined}>
          <summary>
            <FlaskConical /> Test an assumption
          </summary>
          <p>Change one amount or introduce a conflicting reading. The record stays intact.</p>
          <label>
            Observed field
            <select
              value={field.id}
              onChange={(ev) => {
                choose(ev.target.value)
                write('')
              }}
            >
              {options.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Alternative {field.unit || 'value'} · reported {present(field)}
            <input
              type="number"
              step="any"
              inputMode="decimal"
              placeholder="Enter a different value"
              value={value}
              onChange={(ev) => write(ev.target.value)}
            />
          </label>
          <div className="experiment-actions">
            <button className="btn" disabled={bad} onClick={() => apply('replace')}>
              Substitute
            </button>
            <button className="btn" disabled={bad} onClick={() => apply('dispute')}>
              Dispute
            </button>
          </div>
          {modified && (
            <>
              <p>
                {e.nodes.get(modified.field)?.hypothetical
                  ? 'Simulated ' +
                    (modified.action === 'replace' ? 'substitution' : 'conflict') +
                    ' on ' +
                    base.nodes.get(modified.field)?.label +
                    '.'
                  : 'Inactive: the input is unavailable or unresolved.'}
              </p>
              <button className="text-link" onClick={() => edit({ intervention: undefined })}>
                <RotateCcw /> Clear assumption
              </button>
            </>
          )}
        </details>
      )}
    </div>
  )
}

function Handover({ p, base, e }: { p: Project; base: Evaluation; e: Evaluation }) {
  const { scope, edit } = useWork()
  const { projected, singles, atRisk } = useMemo(() => lossReport(p, base, e), [p, base, e])
  const people = unique(base.available.flatMap((d) => d.owners)).filter(
    (person) => !scope.absent.includes(person),
  )
  const [lookup, filter] = useState('')
  const targets = people.filter((n) => n.toLowerCase().includes(lookup.toLowerCase())).slice(0, 100)
  const [recipient, set] = useState('')
  const owner = targets.includes(recipient) ? recipient : targets[0]
  const transfers = scope.handoffs ?? []
  const lost = projected.filter((x) => e.state.get(x.source.id) === 'Staff loss')
  return (
    <>
      {projected.length > 0 && (
        <div className="handoff-panel">
          <h3>Programs at risk</h3>
          {atRisk.length ? (
            <p>{atRisk.map((r) => r.name).join(' · ')}</p>
          ) : (
            <p>No tracked conclusion lost support.</p>
          )}
          {!!lost.length && (
            <>
              <h3>Handover priorities</h3>
              <p>
                Records ranked by dependent programs, then by lost findings. Several records may be required
                together.
              </p>
              {people.length > 100 && (
                <label>
                  Find a backup
                  <input type="search" value={lookup} onChange={(ev) => filter(ev.target.value)} />
                </label>
              )}
              {owner ? (
                <label>
                  Assign a backup
                  <select value={owner} onChange={(ev) => set(ev.target.value)}>
                    {targets.map((person) => (
                      <option key={person}>{person}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>No remaining custodian available.</small>
              )}
              {lost.slice(0, 6).map(({ source, affected, projects }) => (
                <button
                  disabled={!owner}
                  className="item"
                  key={source.id}
                  onClick={() =>
                    edit({
                      handoffs: [
                        ...transfers.filter((h) => h.doc !== source.id),
                        { doc: source.id, owner },
                      ],
                    })
                  }
                >
                  <span className="item-label">
                    {source.title}
                    <small>
                      {projects.length} programs · {affected} dependent findings · Hand over
                    </small>
                  </span>
                  <ShieldCheck />
                </button>
              ))}
              {lost.length > 6 && <small>Showing the first six. Each handover updates this order.</small>}
            </>
          )}
        </div>
      )}
      {transfers.length > 0 && (
        <div className="handoff-panel">
          <h3>Simulated handovers</h3>
          {transfers.map((x) => (
            <button
              key={x.doc}
              className="item"
              onClick={() => edit({ handoffs: transfers.filter((h) => h.doc !== x.doc) })}
            >
              <span className="item-label">
                {base.byId.get(x.doc)?.title}
                <small>
                  {x.owner}
                  {scope.absent.includes(x.owner) ? ' also absent' : ''} · Undo
                </small>
              </span>
              <RotateCcw />
            </button>
          ))}
        </div>
      )}
      {singles.length > 0 && (
        <details>
          <summary>{singles.length} single-custodian records</summary>
          {singles.slice(0, 28).map((d) => (
            <p className="micro-row" key={d.id}>
              {d.title} · {d.owners[0]}
            </p>
          ))}
          {singles.length > 28 && <small>First 28 shown.</small>}
        </details>
      )}
    </>
  )
}

export function TeamLab() {
  const { p, e, base, scope, edit, commit } = useWork()
  const teams = p.organization?.teams
  const [busy, wait] = useState(false),
    [err, warn] = useState(''),
    [filter, search] = useState('')
  async function large() {
    wait(true)
    warn('')
    try {
      const { directory } = await import('../engine/enterprise.ts')
      const casefile = directory()
      await commit(casefile)
      navigate(casefile.id, 'people')
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Unable to save simulation.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="experiment">
      {teams && (
        <details open>
          <summary>Simulate a team departure</summary>
          {Object.keys(teams).length > 12 && (
            <label>
              Find a team
              <input type="search" value={filter} onChange={(ev) => search(ev.target.value)} />
            </label>
          )}
          <div className="team-actions">
            {Object.entries(teams)
              .filter(([name]) => name.toLowerCase().includes(filter.toLowerCase()))
              .map(([name, people]) => {
                const removed = people.every((person) => scope.absent.includes(person))
                return (
                  <button
                    key={name}
                    aria-pressed={removed}
                    className="btn"
                    onClick={() =>
                      edit({
                        absent: removed
                          ? scope.absent.filter((x) => !people.includes(x))
                          : unique([...scope.absent, ...people]),
                      })
                    }
                  >
                    {name}
                    {removed && <span aria-hidden="true"> · {people.length} absent</span>}
                  </button>
                )
              })}
          </div>
        </details>
      )}
      <Handover p={p} base={base} e={e} />
      {p.id === 'network' && (
        <details>
          <summary>Scale up the simulation</summary>
          <p>
            Generate a separate synthetic project with 5,000 people, 50 teams and 3,200 records across five
            years. No employee data.
          </p>
          <button className="btn" onClick={large} disabled={busy}>
            {busy ? 'Creating…' : 'Create large simulation'}
          </button>
          {err && <p role="alert">{err}</p>}
        </details>
      )}
    </div>
  )
}

export function SideBySide() {
  const { p, e, base, focus, scope, edit } = useWork()
  const dates = unique(p.docs.map((d) => d.known)).sort()
  const [other, set] = useState(dates.findLast((d) => d < (scope.known || today())) || dates[0] || today())
  const ref = useMemo(() => evaluate(p, { ...scope, known: other }), [other, p, scope])
  // Hold all other conditions fixed. A restoration is explanatory only if
  // replaying the same cutoff without the withdrawal changes the answer.
  const restored = useMemo(
    () => (scope.excluded.length ? evaluate(p, { ...scope, known: other, excluded: [] }) : ref),
    [scope, ref, p, other],
  )
  const mixed = !!(scope.absent.length || scope.intervention || scope.handoffs?.length)
  const currentRestored = useMemo(
    () => (scope.excluded.length && mixed ? evaluate(p, { ...scope, excluded: [] }) : base),
    [scope, p, base, mixed],
  )
  const a = e.nodes.get(focus),
    b = ref.nodes.get(focus)
  const diff = ref.available.filter((d) => e.state.get(d.id) !== 'Available')
  const additions = e.available.filter((d) => ref.state.get(d.id) !== 'Available')
  return (
    <div className="experiment">
      <details>
        <summary>
          <CalendarRange /> Compare two dates
        </summary>
        <p>Hold the effective date and all assumptions fixed. Change only when the record became public.</p>
        <label>
          Comparison cutoff
          <input type="date" value={other} onChange={(ev) => set(ev.target.value || today())} />
        </label>
        <strong>{a?.label || b?.label || 'Records available'}</strong>
        <div className="time-pair">
          {(
            [
              [ref, b, other],
              [e, a, scope.known || today()],
            ] as const
          ).map(([ev, n, known], i) => (
            <div key={i}>
              <small>{known}</small>
              <b>{n ? present(n, true) : a || b ? 'Absent' : ev.available.length}</b>
              {n?.status === 'Unknown' ? (
                <small>
                  {(i ? currentRestored : restored).nodes.get(focus)?.value != null && scope.excluded.length
                    ? 'Evidence withheld'
                    : (i ? restored : currentRestored).nodes
                          .get(focus)
                          ?.sources.some((d) => ev.state.get(d) === 'Not yet known')
                      ? 'Not yet disclosed'
                      : 'Missing inputs'}
                </small>
              ) : (
                n && <State status={n.status} />
              )}
            </div>
          ))}
        </div>
        {scope.excluded.length > 0 && (
          <p className="paired-note">
            {scope.excluded.length} {scope.excluded.length === 1 ? 'source' : 'sources'} withheld on both
            dates.{' '}
            <button className="text-link" onClick={() => edit({ excluded: [] })}>
              Restore withheld sources
            </button>
          </p>
        )}
        <button
          className="text-link"
          onClick={() => {
            set(scope.known || today())
            edit({ known: other })
          }}
        >
          Swap cutoffs
        </button>
        {!diff.length && !additions.length && <p>Both dates expose the same sources.</p>}
        {diff.length > 0 && (
          <p>
            Only on the left:{' '}
            {diff
              .slice(0, 5)
              .map((d) => d.title)
              .join(' · ')}
            {diff.length > 5 ? ' …' : ''}
          </p>
        )}
        {additions.length > 0 && (
          <p>
            Only on the right:{' '}
            {additions
              .slice(0, 5)
              .map((d) => d.title)
              .join(' · ')}
            {additions.length > 5 ? ' …' : ''}
          </p>
        )}
      </details>
      {p.docs.some((d) => d.ingested) && (
        <details>
          <summary>Archive arrival</summary>
          <p>
            Filter by when records were imported here, even if they report earlier events. Built-in records
            have no local arrival constraint.
          </p>
          <label>
            Recorded here by
            <input
              type="date"
              value={scope.recorded || ''}
              onChange={(ev) => edit({ recorded: ev.target.value || undefined })}
            />
          </label>
          <button className="text-link" onClick={() => edit({ recorded: undefined })}>
            All arrivals
          </button>
        </details>
      )}
    </div>
  )
}
