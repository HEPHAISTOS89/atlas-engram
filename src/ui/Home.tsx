import { useState, useRef } from 'react'
import { ArrowRight, ArrowUpRight, FileUp, CirclePlay, HardDrive, Plus, Network } from 'lucide-react'
import { Opening } from './Casebook.tsx'
import { SourceRelief } from './Armillary.tsx'
import { Dialog, ErrorNote, GuideButton, Mark } from './common.tsx'
import { makeProject, uid, dateText } from '../engine/model.ts'
import type { Project } from '../engine/model.ts'
import { navigate } from './storage.ts'
import '../space/instrument.css'

type Props = {
  start: () => void
  projects: Project[]
  commit: (p: Project) => Promise<void>
  guide: () => void
}
export function Home({ projects, commit, guide, start }: Props) {
  const library = useRef<HTMLElement>(null)
  const demo = projects.find((w) => w.id === 'tideglass')
  function browse() {
    const area = library.current
    if (!area) return
    area.focus({ preventScroll: true })
    area.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    })
  }
  const worlds = projects.filter((w) => w.origin !== 'Imported' && w.id !== 'tideglass')
  const personal = projects
    .filter((p) => p.origin === 'Imported')
    .sort((a, b) => b.modified.localeCompare(a.modified))
  const [id, set] = useState((worlds.find((w) => w.id === 'portfolio') ?? worlds[0]).id),
    [mine, setMine] = useState(personal.length > 0)
  const showCover = !!demo && !personal.length
  const Heading = showCover ? 'h2' : 'h1'
  const [create, newCase] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const [projectName, name] = useState(''),
    [question, ask] = useState('')
  const items = mine ? personal : worlds
  const selected = items.find((p) => p.id === id) || items[0]

  // On touch a row gets focus on pointerdown. Resizing the headline at that
  // point moves the link out from under the finger before its click fires.
  const keyboardPreview = (id: string) => {
    if (document.documentElement.dataset.input === 'keys') set(id)
  }
  function openCreate() {
    name('')
    ask('')
    setError('')
    newCase(true)
  }
  async function submit(withSource: boolean) {
    if (!projectName.trim()) return
    setPending(true)
    setError('')
    const p = makeProject(uid(), projectName.trim(), question.trim())
    try {
      await commit(p)
      navigate(p.id, withSource ? 'import' : 'map')
    } catch (err) {
      setError(String(err))
    } finally {
      setPending(false)
    }
  }
  return (
    <main className={'homepage folio' + (showCover ? ' case-edition' : '')}>
      <header>
        <div className="wrap bar">
          <Mark />
          <div className="actions">
            {showCover && import.meta.env.VITE_PUBLIC_FILM === '1' && (
              <a href="./film/" className="demo-link" aria-label="Watch film" title="Watch film">
                <CirclePlay />
                <span>Watch film</span>
              </a>
            )}
            {!showCover && (
              <a
                href="#/tideglass/investigate"
                className="demo-link"
                aria-label="Try demo: Tideglass"
                onClick={(ev) => {
                  if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey && !ev.altKey && ev.button === 0) start()
                }}
              >
                <CirclePlay />
                <span>Try demo</span>
              </a>
            )}
            <a href="#/evaluation" className="review-link">
              Evaluation
            </a>
            <GuideButton onClick={guide} />
            <button className="btn primary" onClick={openCreate}>
              <Plus />
              New project
            </button>
          </div>
        </div>
      </header>
      {showCover && <Opening project={demo} start={start} browse={browse} />}
      <section className="wrap home-grid" aria-label="Library" ref={library} tabIndex={-1}>
        <section className="feature">
          {selected ? (
            <>
              <div className="home-intro" key={selected.id}>
                <div className="case-index">
                  {!mine && <span>{String(items.indexOf(selected) + 1).padStart(2, '0')}</span>}
                  {selected.title}
                </div>
                <Heading className={mine ? 'project-heading' : undefined}>
                  {selected.question || 'Start with a question about your sources.'}
                </Heading>
              </div>
              <div className="case-focus">
                <a
                  className="inquire btn primary"
                  href={'#/' + selected.id + (selected.docs.length ? '/investigate' : '/import')}
                >
                  {selected.docs.length ? 'Investigate' : 'Add sources'}
                  <ArrowRight />
                </a>
                {!!selected.docs.length && (
                  <a className="map-link bare" href={'#/' + selected.id}>
                    <Network />
                    Evidence map
                  </a>
                )}
              </div>
              <SourceRelief project={selected} />
            </>
          ) : (
            <div className="home-intro">
              <Heading>My projects</Heading>
              <p>Start with one source.</p>
            </div>
          )}
        </section>
        <div className="library">
          <div className="tabs" role="group" aria-label="Workspace library">
            <button className={!mine ? 'selected' : ''} aria-pressed={!mine} onClick={() => setMine(false)}>
              Case library
            </button>
            <button className={mine ? 'selected' : ''} aria-pressed={mine} onClick={() => setMine(true)}>
              My projects
            </button>
          </div>
          {mine ? (
            <div className="personal">
              {personal.map((p) => (
                <a
                  href={'#/' + p.id}
                  key={p.id}
                  className={'home-row project-row' + (p === selected ? ' highlight' : '')}
                  onFocus={() => keyboardPreview(p.id)}
                  onPointerEnter={(ev) => {
                    if (ev.pointerType === 'mouse' && matchMedia('(min-width: 801px)').matches) set(p.id)
                  }}
                >
                  <div>
                    <small>
                      {p.docs.length} sources · Saved {dateText(p.modified)}
                    </small>
                    <h2>{p.title}</h2>
                    {p.question && <p>{p.question}</p>}
                  </div>
                  <ArrowUpRight />
                </a>
              ))}
              <button className="btn" onClick={openCreate}>
                <Plus />
                Create a project
              </button>
            </div>
          ) : (
            worlds.map((w, index) => (
              <a
                href={'#/' + w.id + (w.id === 'portfolio' ? '/investigate' : '')}
                key={w.id}
                className={'home-row ' + (w === selected ? 'highlight' : '')}
                onPointerEnter={(ev) => {
                  if (ev.pointerType === 'mouse' && matchMedia('(min-width: 801px)').matches) set(w.id)
                }}
                onFocus={() => keyboardPreview(w.id)}
              >
                <div>
                  <span className="row-idx" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h2>{w.title}</h2>
                  <small>
                    {w.domain}
                    <span className="dot" />
                    {w.origin === 'Public' ? 'Public records' : 'Synthetic'}
                  </small>
                </div>
                <ArrowUpRight />
              </a>
            ))
          )}
          {!mine && (
            <button className="start-row" onClick={openCreate}>
              <FileUp />
              Import files
            </button>
          )}
        </div>
      </section>
      <footer className="wrap">
        <a className="review-footer" href="#/evaluation">
          Evaluation lab <ArrowUpRight />
        </a>
      </footer>
      {create && (
        <Dialog
          title="New project"
          onClose={() => {
            if (!pending) newCase(false)
          }}
        >
          <form
            onSubmit={(ev) => {
              ev.preventDefault()
              submit(false)
            }}
          >
            <label>
              Project name
              <input
                data-focus
                required
                maxLength={72}
                placeholder="Studio expansion"
                value={projectName}
                onChange={(ev) => name(ev.target.value)}
              />
            </label>
            <label>
              Investigation question <small>Optional</small>
              <textarea
                maxLength={240}
                rows={3}
                placeholder="Can we stay within the approved budget?"
                value={question}
                onChange={(ev) => ask(ev.target.value)}
              />
            </label>
            <p className="muted">
              <HardDrive /> Stored locally in this browser. No uploads.
            </p>
            <ErrorNote value={error} />
            <div className="form-bottom">
              <button className="btn" disabled={pending || !projectName.trim()}>
                Create empty
              </button>
              <button
                className="btn primary"
                type="button"
                onClick={() => submit(true)}
                disabled={pending || !projectName.trim()}
              >
                Create & add source <ArrowRight />
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </main>
  )
}
