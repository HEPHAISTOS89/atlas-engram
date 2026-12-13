import { Connections, LinkedSources } from './Connections.tsx'
import { ConflictLab } from './ConflictLab.tsx'
import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ChevronRight,
  FileText,
  FlaskConical,
  FolderPlus,
  Orbit,
  Search,
  SquareFunction,
} from 'lucide-react'
import { clip, dateText, entryKey, normalize } from '../engine/model.ts'
import type { Status } from '../engine/model.ts'
import { operations, present, provenance } from '../engine/evidence.ts'
import { Excerpts, Item, State } from './common.tsx'
import { useWork } from './workspace.ts'

export function Blank() {
  const { p, open, frozen, restore } = useWork()
  return (
    <div className="blank">
      <Orbit className="big" />
      <h2>{p.question || 'Start with a source'}</h2>
      <p>
        Drop in a text PDF, a spreadsheet or a note. Tracefold turns fields into points you can inspect, compare
        and connect.
      </p>
      {frozen ? (
        <button className="btn" onClick={() => restore()}>
          Leave snapshot
        </button>
      ) : (
        <button className="btn primary" onClick={() => open('import')}>
          <FolderPlus />
          Add first source
        </button>
      )}
    </div>
  )
}

export function Inspector() {
  const { e, focus, select, open, mode, showSource, p, base, frozen, go } = useWork()
  const [count, more] = useState(12)
  const n = e.nodes.get(focus),
    doc = e.byId.get(focus)
  const conflicts = [...e.nodes.values()].filter((f) => !f.rule && f.status === 'Conflict')
  const refs = n ? provenance(e, n.id) : []
  const outbound = e.downstream.get(focus) || []
  const entries = doc?.entries || []
  // Keep citation indices stable. In long mixed reports, put the extracted
  // observations before surrounding prose, not navigation/footer fragments.
  const ordered = entries.map((x, i) => {
    const nav =
      /\b(?:skip to (?:main )?content|accessibility help|privacy (?:statement|policy)|windows apps outlook|all rights reserved|site map|sign in to)\b/i.test(
        x.quote,
      )
    const rank =
      x.assertion === 'measure'
        ? 0
        : nav
          ? 6
          : x.assertion === 'polarity'
            ? 1
            : !x.prose
              ? 2
              : /\b(?:CEO|CFO|revenue|expenses|earnings|research and development)\b/i.test(x.quote)
                ? 3
                : 4
    return { i, text: !!x.prose, rank }
  })
  const prose = ordered.filter((x) => x.text).length
  if (entries.length > 30) ordered.sort((a, b) => a.rank - b.rank)
  const here = !!doc && e.state.get(doc.id) === 'Available'
  return (
    <div className="inset stack inspector-body">
      <div className="line">
        <small>
          {p.domain} ·{' '}
          {p.origin === 'Public' ? 'Public data' : p.origin === 'Synthetic' ? 'Synthetic' : 'Local'}
        </small>
        {n ? <State status={n.status} /> : doc ? <State status="Source" /> : null}
      </div>
      {n ? (
        <>
          <div className="finding">
            <h2>{n.rule?.question || n.label}</h2>
            {n.value != null && (
              <div className={'result ' + (String(n.value).length > 48 ? 'long' : '')}>{present(n)}</div>
            )}
            <p>{n.reason}</p>
          </div>
          {n.rule && (
            <div className="dependencies">
              <div className="line">
                <h3>Inputs</h3>
                <span className="expression">{operations[n.rule.op]}</span>
              </div>
              {n.rule.inputs.map((id, i) => (
                <Item key={id} id={id} e={e} open={select} prefix={String.fromCharCode(i + 65)} />
              ))}
              {n.rule.note && n.rule.note !== n.reason && <p className="context-note">{n.rule.note}</p>}
            </div>
          )}
          {focus.startsWith('x:') ? <LinkedSources /> : <Connections />}
          {!focus.startsWith('x:') && !!n.sources.length && (
            <button className="btn full break" onClick={() => mode('documents')}>
              <FlaskConical />
              Break the conclusion <ArrowRight />
            </button>
          )}
          {!!outbound.length && (
            <div>
              <h3>Used in</h3>
              {outbound.map((id) => (
                <Item key={id} id={id} e={e} open={select} />
              ))}
            </div>
          )}
          {!!refs.length && (
            <div>
              <h3>
                Evidence · {refs.length} {refs.length === 1 ? 'entry' : 'entries'}
              </h3>
              <Excerpts e={e} refs={refs} open={showSource} limit={count} />
              {refs.length > count && (
                <button className="text-link" onClick={() => more(count + 20)}>
                  Show more excerpts
                </button>
              )}
            </div>
          )}
          {n.rounded?.length ? (
            <div>
              <h3>Rounded accounts</h3>
              <p className="context-note">Compatible, but not used as exact inputs.</p>
              <Excerpts e={e} refs={n.rounded} open={showSource} limit={count} />
            </div>
          ) : null}
          {!refs.length && n.status === 'Unknown' && !frozen && (
            <button className="btn" onClick={() => open('import')}>
              Add evidence
            </button>
          )}
        </>
      ) : doc ? (
        <>
          <div className="finding">
            <h2>{doc.title}</h2>
            <p>
              {doc.format} · {doc.origin} · {e.state.get(doc.id)}
            </p>
          </div>
          <dl>
            <dt>Valid from</dt>
            <dd>{dateText(doc.valid)}</dd>
            <dt>Known from</dt>
            <dd>{dateText(doc.known)}</dd>
            <dt>Custody</dt>
            <dd>{doc.owners.join(', ') || 'Shared archive'}</dd>
          </dl>
          {here ? (
            <>
              <button className="btn full" onClick={() => showSource(doc.id)}>
                <BookOpen />
                Read source
              </button>
              <button className="btn full" onClick={() => mode('documents')}>
                <FlaskConical />
                Test removing this source
              </button>
              <Connections />
              <div>
                <h3>
                  {!prose
                    ? 'Reported fields · ' + entries.length
                    : prose === entries.length
                      ? 'Passages · ' + prose
                      : entries.length - prose + ' fields · ' + prose + ' passages'}
                </h3>
                {ordered.slice(0, count).map(({ i, rank }, pos) => (
                  <div key={i}>
                    {entries.length > 30 &&
                      (pos === 0 ||
                        (rank > 0 && ordered[pos - 1].rank === 0) ||
                        (rank >= 3 && ordered[pos - 1].rank < 3)) && (
                        <small className="entry-kind">
                          {rank === 0 ? 'Measurements' : rank < 3 ? 'Other fields' : 'Text excerpts'}
                        </small>
                      )}
                    <Item id={entryKey(doc, i)} e={e} open={select} />
                  </div>
                ))}
                {entries.length > count && (
                  <button className="text-link" onClick={() => more(count + 20)}>
                    Show more
                  </button>
                )}
              </div>
            </>
          ) : (
            <p>Unavailable in this view. Review the dates and any exclusions in effect.</p>
          )}
        </>
      ) : (
        <>
          <State status="Unknown" />
          <p>{base.nodes.get(focus)?.label || 'This point'} has no available record in this view.</p>
        </>
      )}
      {!!conflicts.length && (
        <button className="notice" onClick={() => select(conflicts[0].id)}>
          <AlertTriangle /> {conflicts.length} conflicting {conflicts.length === 1 ? 'field' : 'fields'} in
          scope <ChevronRight />
        </button>
      )}
      <button className="text-link" onClick={() => go('investigate')}>
        Investigate the evidence <ArrowRight />
      </button>
    </div>
  )
}

export function Records() {
  const { p, e, inspect, showSource, open, frozen, claimToCheck } = useWork()
  const [view, show] = useState<'sources' | 'findings' | 'conflicts'>(
    claimToCheck ? 'conflicts' : 'sources',
  )
  const [filter, narrow] = useState<Status | ''>(''),
    [q, search] = useState(''),
    [count, more] = useState(30)
  const query = normalize(q)
  const docs = p.docs.filter(
    (d) =>
      !query ||
      normalize(d.title + ' ' + d.owners.join(' ') + ' ' + d.format).includes(query) ||
      (e.state.get(d.id) === 'Available' && normalize(d.text).includes(query)),
  )
  const nodes = [...e.nodes.values()]
    .toReversed()
    .filter(
      (n) =>
        (!filter || n.status === filter) &&
        (!query || normalize(n.label + ' ' + present(n)).includes(query)),
    )
  const isSources = view === 'sources'
  const total = isSources ? docs.length : nodes.length
  return (
    <div className="scroll-area">
      <div className="content records">
        <div className="section-head">
          <div>
            <h2>Evidence register</h2>
            <p>
              {e.available.length} of {e.docs.length} sources in scope. Open a record to check its text.
            </p>
          </div>
          {!frozen && (
            <button className="btn" onClick={() => open('formula')}>
              <SquareFunction />
              New formula
            </button>
          )}
        </div>
        <div className="tabs">
          <button
            className={isSources ? 'selected' : ''}
            onClick={() => {
              show('sources')
              more(30)
            }}
          >
            Sources <span>{p.docs.length}</span>
          </button>
          <button
            className={view === 'findings' ? 'selected' : ''}
            onClick={() => {
              show('findings')
              more(30)
            }}
          >
            Findings <span>{e.nodes.size}</span>
          </button>
          <button className={view === 'conflicts' ? 'selected' : ''} onClick={() => show('conflicts')}>
            Conflicts
          </button>
        </div>
        {view === 'conflicts' ? (
          <ConflictLab />
        ) : (
          <>
            <div className="register-controls">
              <label className="search-field">
                <Search />
                <input
                  type="search"
                  value={q}
                  onChange={(ev) => {
                    search(ev.target.value)
                    more(30)
                  }}
                  placeholder={isSources ? 'Search title, custodian or text' : 'Search labels or values'}
                  aria-label="Search register"
                />
              </label>
              {!isSources && (
                <select
                  value={filter}
                  aria-label="Finding status"
                  onChange={(ev) => narrow(ev.target.value as Status)}
                >
                  <option value="">All statuses</option>
                  {(['Reported', 'Derived', 'Conflict', 'Unknown'] as const).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
            {isSources ? (
              <div className="source-list">
                {!!docs.length && (
                  <div className="source-row header">
                    <span>Record</span>
                    <span>Valid from</span>
                    <span>Known from</span>
                    <span>Access</span>
                  </div>
                )}
                {docs.slice(0, count).map((d) => {
                  const status = e.state.get(d.id)
                  return (
                    <button className="source-row" key={d.id} onClick={() => showSource(d.id)}>
                      <span className="doc-name">
                        <FileText />
                        <span>
                          {d.title}
                          <small>
                            {d.format} · {d.origin} · {clip(d.owners.join(', ') || 'Shared', 65)}
                          </small>
                        </span>
                      </span>
                      <span className="date">
                        <span>Valid </span>
                        {d.valid}
                      </span>
                      <span className="date">
                        <span>Known </span>
                        {d.known}
                      </span>
                      <span className={status === 'Available' ? 'available' : 'inactive'}>{status}</span>
                      <ChevronRight className="chev" />
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="finding-list">
                {nodes.slice(0, count).map((n) => (
                  <Item
                    e={e}
                    id={n.id}
                    key={n.id}
                    open={inspect}
                    after={n.status + ' · ' + n.sources.length + ' sources'}
                  />
                ))}
              </div>
            )}
            {!total && <p className="no-match">No matching {view}.</p>}
            {total > count && (
              <button className="text-link" onClick={() => more(count + 30)}>
                Show more · {count} of {total}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
