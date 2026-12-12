import { openDB } from 'idb'
import type { Project, Frame } from '../engine/model.ts'
import { worlds } from '../engine/library.ts'

export type Pending = Frame & { id: string; question: string; project: string; at: string }
const db = openDB('atlas-engram', 2, {
  upgrade(db, oldVersion) {
    if (oldVersion < 1) db.createObjectStore('projects', { keyPath: 'id' })
    if (oldVersion < 2) {
      db.createObjectStore('pending', { keyPath: 'id' }).createIndex('project', 'project')
      db.createObjectStore('epochs')
    }
  },
  blocking() {
    db.then((conn) => conn.close())
  },
})
export async function unfinished(id: string): Promise<Pending[]> {
  const list: Pending[] = await (await db).getAllFromIndex('pending', 'project', id)
  return list.sort((a, b) => b.at.localeCompare(a.at))
}
export async function checkpoint(item: Pending, version: number) {
  const conn = await db
  const tx = conn.transaction(['projects', 'epochs', 'pending'], 'readwrite', { durability: 'strict' })
  const previous: Project | undefined = await tx.objectStore('projects').get(item.project)
  if ((previous?.version ?? (await tx.objectStore('epochs').get(item.project)) ?? 0) !== version)
    throw Error(stale)
  const store = tx.objectStore('pending')
  if (!(await store.getKey(item.id)) && (await store.index('project').count(item.project)) >= 10)
    throw Error('Resume or dismiss an unfinished question first.')
  await store.put(item)
  await tx.done
}
export async function dismiss(id: string) {
  await (await db).delete('pending', id)
}
const stale = 'A second tab updated this project. Reload the page before editing it again.'
export async function load() {
  const tx = (await db).transaction(['projects', 'epochs'])
  const saved: Project[] = await tx.objectStore('projects').getAll()
  const epochs = await Promise.all(worlds.map((w) => tx.objectStore('epochs').get(w.id)))
  return [
    ...worlds.map((w, i) => saved.find((p) => p.id === w.id) || { ...w, version: epochs[i] || 0 }),
    ...saved
      .filter((p) => !worlds.some((w) => w.id === p.id))
      .sort((a, b) => b.modified.localeCompare(a.modified)),
  ]
}
export async function save(p: Project, remove = false) {
  const tx = (await db).transaction(['projects', 'pending', 'epochs'], 'readwrite', {
    durability: 'strict',
  })
  const projects = tx.objectStore('projects'),
    pending = tx.objectStore('pending'),
    epochs = tx.objectStore('epochs')
  const previous: Project | undefined = await projects.get(p.id)
  if ((previous?.version ?? (await epochs.get(p.id)) ?? 0) !== p.version) throw Error(stale)
  const updated = { ...p, version: p.version + 1, modified: new Date().toISOString() }
  if (remove) {
    await projects.delete(p.id)
    for (const id of await pending.index('project').getAllKeys(p.id)) await pending.delete(id)
    await epochs.put(updated.version, p.id)
  } else {
    await projects.put(updated)
    if (updated.runs[0]) await pending.delete(updated.runs[0].id)
  }
  await tx.done
  return updated
}
export function navigate(id = '', tab = 'map') {
  location.hash = id ? '/' + id + (tab === 'map' ? '' : '/' + tab) : '/'
}
export const route = () => location.hash.replace(/^#\/?/, '').split('/')
export function download(name: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.download = name.replace(/[^\w .-]/g, '_')
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
