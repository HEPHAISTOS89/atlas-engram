import { topicView } from '../engine/relations.ts'
import { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  Database,
  FlaskConical,
  History,
  Orbit,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  ScanSearch,
  Search,
  SquareFunction,
} from 'lucide-react'
import { cleared, dateText, rewind } from '../engine/model.ts'
import type { Frame, Project, Scope } from '../engine/model.ts'
import { baseline, inExperiment } from '../engine/experiments.ts'
import { evaluate } from '../engine/evidence.ts'
import { Work, tabs } from './workspace.ts'
import type { Modal, Tab } from './workspace.ts'
import { FieldGuide, GuideButton, Mark, Success } from './common.tsx'
import { navigate } from './storage.ts'
import { Graph } from './Graph.tsx'
import { Blank, Inspector, Records } from './Records.tsx'
import { Find, Formula, ImportSource, Settings, SnapshotForm, SourceReader } from './Forms.tsx'
import { Stress, Timeline, TimeMachine } from './Counterfactual.tsx'
import { Investigate } from './Investigate.tsx'

const names = {
  map: 'Evidence map',
  sources: 'Sources',
  investigate: 'Investigate',
  time: 'Time machine',
  stress: 'Stress tests',
}
const compact = {
  map: 'Map',
  sources: 'Sources',
  investigate: 'Investigate',
  time: 'Time',
  stress: 'Tests',
}
const icons = {
  map: Orbit,
  sources: Database,
  investigate: ScanSearch,
  time: History,
  stress: FlaskConical,
}
type Props = {
  demo?: boolean
  raw: Project
  page?: string
  projects: Project[]
  commit: (p: Project, remove?: boolean) => Promise<void>
}
export function Desk({ demo, raw, page, projects, commit }: Props) {
  const tab: Tab = page === 'people' ? 'stress' : tabs.find((t) => t === page) || 'map'
  const [scope, scopeTo] = useState(cleared),
    [slice, freeze] = useState<Frame>()
  const [panel, open] = useState<Modal | undefined>(page === 'import' ? 'import' : undefined)
  const [history, move] = useState<string[]>([]),
    [stress, stressMode] = useState<'documents' | 'people'>(page === 'people' ? 'people' : 'documents')
  const [claimToCheck, prepare] = useState('')
  const [reading, setReading] = useState(false)
  useEffect(() => {
    const small = window.matchMedia('(max-width:850px)')
    const reset = () => setReading(false)
    small.addEventListener('change', reset)
    return () => small.removeEventListener('change', reset)
  }, [])
  const [message, toast] = useState('')
  const p = useMemo(() => (slice ? rewind(raw, slice) : raw), [raw, slice])
  const active = history.at(-1) || p.focus
  const hub = active.startsWith('x:') && (tab === 'map' || tab === 'time' || tab === 'stress') ? active : ''
  const current = useMemo(() => evaluate(p, scope), [p, scope])
  const e = useMemo(() => (hub ? topicView(current, hub) : current), [hub, current])
  const base = useMemo(
    () =>
      inExperiment(scope)
        ? hub
          ? topicView(evaluate(p, baseline(scope)), hub)
          : evaluate(p, baseline(scope))
        : e,
    [p, e, scope, hub],
  )
  const first = p.docs[0]?.id || ''
  const root = base.nodes.has(p.focus) || base.byId.has(p.focus) ? p.focus : first
  const focus = base.nodes.has(active) || base.byId.has(active) ? active : root
  const frozen = !!slice
  const go = (tab: Tab) => navigate(raw.id, tab)
  const edit = (patch: Partial<Scope>) => scopeTo((s) => ({ ...s, ...patch }))
  const close = () => open(undefined)
  function select(id: string) {
    if (id !== focus) move((prev) => [...prev.slice(-31), id])
  }
  const inspect = (id: string) => {
    select(id)
    if (tab !== 'map') go('map')
  }
  const showSource = (id: string, index?: number) => open({ doc: id, index })
  const restore = (frame?: Frame) => {
    freeze(frame)
    scopeTo(frame ? frame.scope : cleared())
    if (frame) move([])
  }
  const mode = (m: typeof stress) => {
    stressMode(m)
    go('stress')
  }
  useEffect(() => {
    if (page === 'import') window.history.replaceState(null, '', '#/' + raw.id)
  }, [page, raw.id])
  useEffect(() => {
    setReading(false)
    toast('')
    if (page !== 'import') close()
    if (tab !== 'sources') prepare('')
  }, [tab, page])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => toast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [message])
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (panel) return
      if (ev.key === 'Escape' && !ev.defaultPrevented) setReading(false)
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault()
        open('find')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel])
  const modified = frozen || inExperiment(scope) || scope.known || scope.valid || scope.recorded
  const aligned = !!scope.valid && scope.valid === scope.known
  const scopeName = [
    frozen ? 'Frozen archive' : '',
    scope.valid ? (aligned ? 'As of ' : 'Valid ') + dateText(scope.valid) : '',
    scope.recorded ? 'Recorded by ' + scope.recorded : '',
    scope.intervention
      ? 'Simulated ' + (scope.intervention.action === 'replace' ? 'assumption' : 'conflict')
      : '',
    scope.handoffs?.length ? scope.handoffs.length + ' handovers' : '',
    scope.known && !aligned ? 'Known ' + dateText(scope.known) : '',
    scope.excluded.length ? scope.excluded.length + ' withheld' : '',
    scope.absent.length ? scope.absent.length + ' absent' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Work.Provider
      value={{
        p,
        raw,
        e,
        base,
        scope,
        focus,
        root,
        tab,
        frozen,
        stress,
        mode,
        edit,
        restore,
        commit,
        toast,
        close,
        open,
        select,
        inspect,
        showSource,
        claimToCheck,
        testClaim: (text: string) => {
          prepare(text)
          go('sources')
        },
        go,
      }}
    >
      <main className={reading ? 'desk focus-mode' : 'desk'}>
        <header className="desk-header">
          <div className="bar">
            <div className="identity">
              <Mark />
              <h1>
                <button
                  className="project-btn"
                  onClick={() => open('settings')}
                  aria-label={'Project menu: ' + p.title}
                >
                  <span>{p.title}</span>
                  <ChevronDown />
                </button>
              </h1>
            </div>
            <nav className="tabs workspace-tabs" aria-label="Workspace">
              {tabs.map((k) => {
                const Icon = icons[k]
                return (
                  <a
                    key={k}
                    href={'#/' + p.id + (k === 'map' ? '' : '/' + k)}
                    aria-label={names[k]}
                    className={tab === k ? 'selected' : ''}
                    aria-current={tab === k ? 'page' : undefined}
                  >
                    <Icon />
                    <span>{names[k]}</span>
                    <span>{compact[k]}</span>
                  </a>
                )
              })}
            </nav>
            <div className="actions">
              {(tab === 'map' || tab === 'investigate') && (
                <button
                  type="button"
                  className="bare reading-mode"
                  aria-pressed={reading}
                  aria-label={reading ? 'Exit focus mode' : 'Focus mode'}
                  title={reading ? 'Exit focus mode (Esc)' : 'Focus mode'}
                  onClick={() => setReading(!reading)}
                >
                  {reading ? (
                    <>
                      <PanelRightOpen /> Exit focus
                    </>
                  ) : (
                    <PanelRightClose />
                  )}
                </button>
              )}
              <button
                className="bare quick"
                aria-label="Search ⌘ K"
                title="Search ⌘ K"
                aria-keyshortcuts="Meta+K Control+K"
                onClick={() => open('find')}
              >
                <Search />
                <span>Search</span>
                <kbd>⌘ K</kbd>
              </button>
              {!frozen && (
                <button
                  className="bare add-formula"
                  aria-label="New formula"
                  title="New formula"
                  onClick={() => open('formula')}
                >
                  <SquareFunction />
                </button>
              )}
              <GuideButton onClick={() => open('guide')} />
              {frozen ? (
                <button className="btn" aria-label="Live view" title="Live view" onClick={() => restore()}>
                  <RotateCcw />
                  <span>Live view</span>
                </button>
              ) : (
                <button
                  className="btn primary"
                  aria-label="Add source"
                  title="Add source"
                  onClick={() => open('import')}
                >
                  <Plus />
                  <span>Add source</span>
                </button>
              )}
            </div>
          </div>
        </header>
        {modified ? (
          <div className="scope-bar">
            <span>{scopeName}</span>
            <button onClick={() => restore()}>
              <RotateCcw />
              Reset view
            </button>
          </div>
        ) : null}
        {tab === 'sources' ? (
          <Records />
        ) : tab === 'investigate' ? (
          <Investigate demo={demo} />
        ) : !p.docs.length ? (
          <Blank />
        ) : (
          <div className="work-grid">
            <div className="map-side">
              <Graph
                initialLayers={tab === 'map' && p.id === 'tideglass'}
                e={e}
                base={base}
                focus={focus}
                root={root}
                select={select}
                find={() => open('find')}
                goBack={history.length ? () => move((prev) => prev.slice(0, -1)) : undefined}
              />
              <Timeline />
            </div>
            <aside className="inspector" key={tab + (tab === 'map' ? focus : '')}>
              {tab === 'time' ? <TimeMachine /> : tab === 'stress' ? <Stress /> : <Inspector />}
            </aside>
          </div>
        )}
        {message && <Success msg={message} />}
        {panel === 'guide' && <FieldGuide close={close} />}
        {panel === 'import' && <ImportSource />}
        {panel === 'formula' && <Formula />}
        {panel === 'snapshot' && <SnapshotForm />}
        {panel === 'settings' && <Settings projects={projects} />}
        {panel === 'find' && <Find />}
        {typeof panel === 'object' && <SourceReader id={panel.doc} index={panel.index} />}
      </main>
    </Work.Provider>
  )
}
