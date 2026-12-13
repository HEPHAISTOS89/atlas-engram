import { useRef, useState } from 'react'
import { ArchiveRestore } from 'lucide-react'
import type { Project } from '../engine/model.ts'
import { errorText, useWork } from './workspace.ts'
import { navigate } from './storage.ts'
import { ErrorNote } from './common.tsx'

export function RestoreArchive() {
  const { commit, close } = useWork()
  const input = useRef<HTMLInputElement>(null)
  const [copy, stage] = useState<Project>()
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  async function parse(file?: File) {
    if (!file) return
    stage(undefined)
    report('')
    wait(true)
    try {
      if (file.size > 32 * 1024 * 1024) throw Error('Use an archive under 32 MiB.')
      const { recover } = await import('../engine/archive.ts')
      stage(recover(await file.text()))
    } catch (e) {
      report(errorText(e))
    } finally {
      wait(false)
      if (input.current) input.current.value = ''
    }
  }
  async function save() {
    if (!copy) return
    wait(true)
    try {
      await commit(copy)
      close()
      navigate(copy.id)
    } catch (e) {
      report(errorText(e))
    } finally {
      wait(false)
    }
  }
  return (
    <details className="reading">
      <summary>Restore archive as a copy</summary>
      <p>
        Choose a Tracefold or legacy ATLAS project export, up to 32 MiB. Sources, formulas and snapshots are copied as local
        data. Past questions become bookmarks; answers must be recomputed.
      </p>
      <input
        hidden
        type="file"
        ref={input}
        accept=".json"
        aria-label="Select archive"
        onChange={(ev) => parse(ev.target.files?.[0])}
      />
      <button disabled={busy} className="btn" onClick={() => input.current?.click()}>
        <ArchiveRestore />
        Choose archive
      </button>
      {copy && (
        <>
          <p>
            {copy.title} · {copy.docs.length} sources, {copy.rules.length} formulas, {copy.snapshots.length}{' '}
            snapshots.
          </p>
          <button disabled={busy} className="btn primary" onClick={save}>
            Create restored copy
          </button>
        </>
      )}
      <ErrorNote value={error} />
    </details>
  )
}
