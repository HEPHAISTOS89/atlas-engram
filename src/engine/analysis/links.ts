import { entryKey, normalize, type Evaluation, type Hit, type Source } from '../model.ts'
import { retrieve, type index } from '../search.ts'
import type { Stage } from './results.ts'

// Resolve explicit, local citations only. A document cannot fetch a resource,
// request an arbitrary tool or change the scope. Duplicate titles stay unresolved.
export function references(e: Evaluation) {
  const titles = new Map<string, Source | null>()
  for (const d of e.available) {
    const title = normalize(d.title)
    titles.set(title, titles.has(title) ? null : d)
  }
  return function resolve(text: string) {
    const docs = new Map<string, Source>()
    const pattern =
      /(?:\[\[([^\[\]\n]{2,140})\]\]|\b(?:see(?: also)?|according to|detailed in|refer to) [“"]([^”"\n]{2,140})[”"])/gi
    for (const match of text.matchAll(pattern)) {
      const d = titles.get(normalize(match[1] || match[2]))
      if (d) docs.set(d.id, d)
      if (docs.size === 4) break
    }
    return [...docs.values()]
  }
}

// Re-plan after the initial retrieval: search the referenced document with
// the original question plus its newly discovered title. Walk two edges at
// most, stop after four searches or six excerpts, never certify the trail.
export function expand(e: Evaluation, idx: ReturnType<typeof index>, q: string, hits: Hit[], stage: Stage) {
  const resolve = references(e)
  const queue = hits.slice(0, 4).map((h) => ({ id: h.id, depth: 0 }))
  const chosen = new Map<string, string>()
  const examined = new Set<string>()
  for (let i = 0; i < queue.length && examined.size < 4 && chosen.size < 6; i++) {
    const { id, depth } = queue[i]
    if (!id.startsWith('t:') || depth >= 2) continue
    const r = e.nodes.get(id)?.refs[0]
    if (!r) continue
    const from = e.byId.get(r.doc)!
    for (const target of resolve(from.entries[r.index].quote)) {
      if (examined.size >= 4 || chosen.size >= 6) break
      if (
        target.id === from.id ||
        examined.has(target.id) ||
        queue.slice(0, i + 1).some((h) => e.nodes.get(h.id)?.refs[0]?.doc === target.id)
      )
        continue
      examined.add(target.id)
      const next = stage(
        'Follow reference',
        () => {
          const ids = new Set(target.entries.flatMap((x, j) => (x.prose ? [entryKey(target, j)] : [])))
          return retrieve(e, q + ' ' + target.title, idx)
            .filter((h) => ids.has(h.id))
            .slice(0, 2)
        },
        (xs) =>
          from.title + ' → ' + target.title + ' · ' + xs.length + ' passages for review. Title link only.',
      )
      if (!next.length) continue
      if (!chosen.has(id)) chosen.set(id, '')
      for (const h of next) {
        if (chosen.size >= 6) break
        if (!chosen.has(h.id)) {
          chosen.set(h.id, from.title)
          queue.push({ id: h.id, depth: depth + 1 })
        }
      }
    }
  }
  return chosen
}
