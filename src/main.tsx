import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/standard.css'
import '@fontsource-variable/newsreader/standard.css'
import '@fontsource-variable/newsreader/standard-italic.css'
import './styles.css'
import './desk.css'
import './research.css'
import { worlds } from './engine/library.ts'
import type { Project } from './engine/model.ts'
import { FieldGuide } from './ui/common.tsx'
import { Home } from './ui/Home.tsx'
import { load, route, save } from './ui/storage.ts'
import { Desk } from './ui/Desk.tsx'

const Lab = lazy(() => import('./ui/Evaluation.tsx').then((m) => ({ default: m.Evaluation })))
function App() {
  const [projects, set] = useState<Project[] | null>(null)
  const [[id, tab], change] = useState(route)
  const [guide, toggle] = useState(false),
    [temporary, limited] = useState(false)
  useEffect(() => {
    load()
      .then(set)
      .catch(() => {
        limited(true)
        set(worlds)
      })
    const onRoute = () => {
      change(route())
      toggle(false)
      scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onRoute)
    return () => window.removeEventListener('hashchange', onRoute)
  }, [])
  const p = projects?.find((w) => w.id === id)
  useEffect(() => {
    document.title = (p ? p.title + ' · ' : id === 'evaluation' ? 'Evaluation · ' : '') + 'Atlas × Engram'
  }, [p?.title, p, id])
  if (!projects)
    return (
      <div role="status" className="loading">
        Opening local archive…
      </div>
    )
  async function commit(project: Project, remove = false) {
    const d = temporary ? { ...project, modified: new Date().toISOString() } : await save(project, remove)
    set((items) => {
      const original = worlds.find((w) => w.id === project.id)
      const updated = remove ? original && { ...original, version: d.version } : d
      const all = items || []
      if (all.some((x) => x.id === d.id))
        return updated ? all.map((x) => (x.id === d.id ? updated : x)) : all.filter((x) => x.id !== d.id)
      return updated ? [...all, updated] : all
    })
  }
  return (
    <>
      {temporary && (
        <div className="warning" role="alert">
          Storage unavailable. This session will not survive a reload.
        </div>
      )}
      {id === 'evaluation' ? (
        <Suspense
          fallback={
            <div className="loading" role="status">
              Opening study…
            </div>
          }
        >
          <Lab />
        </Suspense>
      ) : p ? (
        <Desk key={p.id} projects={projects} raw={p} page={tab} commit={commit} />
      ) : (
        <Home projects={projects} guide={() => toggle(true)} commit={commit} />
      )}
      {guide && <FieldGuide close={() => toggle(false)} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
