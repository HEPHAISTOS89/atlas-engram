import { useState } from 'react'
import { ArrowRight, ArrowUpRight, FileUp, HardDrive, Plus } from 'lucide-react'
import { Armillary } from './Armillary.tsx'
import { Dialog, ErrorNote, GuideButton, Mark } from './common.tsx'
import { makeProject, uid, dateText } from '../engine/model.ts'
import type { Project } from '../engine/model.ts'
import { navigate } from './storage.ts'
import '../space/instrument.css'

type Props = { projects: Project[]; commit: (p: Project) => Promise<void>; guide: () => void }
export function Home({ projects, commit, guide }: Props) {
  const worlds = projects.filter((w) => w.origin !== 'Imported')
  const personal = projects
    .filter((p) => p.origin === 'Imported')
    .sort((a, b) => b.modified.localeCompare(a.modified))
  const [id, set] = useState((worlds.find((w) => w.id === 'portfolio') ?? worlds[0]).id),
    [mine, setMine] = useState(personal.length > 0)
  const [create, newCase] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState('')
  const [projectName, name] = useState(''),
    [question, ask] = useState('')
  const items = mine ? personal : worlds
  const selected = items.find((p) => p.id === id) || items[0]
  const [blank] = useState(() => makeProject('', 'New project', ''))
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
    <main className="homepage folio">
      <header>
        <div className="wrap bar">
          <Mark />
          <div className="actions">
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
      <section className="wrap home-grid">
        <div className="feature">
          <div className="home-intro">
            <h1>
              Follow the <em>evidence.</em>
            </h1>
            <p>Trace a claim to its sources. Remove a document or rewind time to see what holds.</p>
          </div>
          <div className="home-art">
            <Armillary project={selected ?? blank} />
            {selected && (
              <div className="case-focus">
                <a
                  className="inquire"
                  href={'#/' + selected.id + (selected.docs.length ? '/investigate' : '/import')}
                >
                  <span>{selected.docs.length ? 'Investigate' : 'Add sources to'}</span>
                  <strong>
                    {selected.origin === 'Imported'
                      ? selected.title
                      : selected.title.replace(/^The /, 'the ')}
                  </strong>
                  <ArrowRight />
                </a>
              </div>
            )}
          </div>
        </div>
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
                  onFocus={() => set(p.id)}
                  onMouseEnter={() => set(p.id)}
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
              {!personal.length && (
                <>
                  <h2>Start with one source.</h2>
                  <p>
                    Add a document, paste notes, or import a spreadsheet. Projects are stored in this
                    browser profile.
                  </p>
                </>
              )}
              <button className="btn" onClick={openCreate}>
                <Plus />
                Create a project
              </button>
            </div>
          ) : (
            worlds.map((w, i) => (
              <a
                href={'#/' + w.id + (w.id === 'portfolio' ? '/investigate' : '')}
                key={w.id}
                className={'home-row ' + (w === selected ? 'highlight' : '')}
                onMouseEnter={() => set(w.id)}
                onFocus={() => set(w.id)}
              >
                <span className="ordinal">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <small>
                    {w.domain}
                    <span className="dot" /> {w.origin === 'Public' ? 'Public records' : 'Synthetic'}
                  </small>
                  <h2>{w.title}</h2>
                  <p>{w.question}</p>
                </div>
                <ArrowUpRight />
              </a>
            ))
          )}
          {!mine && (
            <button className="start-row" onClick={openCreate}>
              <FileUp />
              Bring your own files <ArrowRight />
            </button>
          )}
        </div>
      </section>
      <footer className="wrap">
        <span>
          <HardDrive />
          Stored in this browser
        </span>
        <a className="review-footer" href="#/evaluation">
          How Atlas is evaluated <ArrowUpRight />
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
