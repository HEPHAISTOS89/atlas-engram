import { retrieve } from '../engine/search.ts'
import type { Evaluation, Hit } from '../engine/model.ts'
export function candidates(e: Evaluation, query: string, ranked?: Hit[]) {
  const eligible = [...e.nodes.values()].filter((n) => n.refs.length)

  const choices = new Set<string>()
  if (eligible.length > 128) {
    for (const row of ranked ?? retrieve(e, query)) {
      if (e.nodes.get(row.id)?.refs.length) choices.add(row.id)
      if (choices.size === 96) break
    }
  }
  const rest = eligible.filter((n) => !choices.has(n.id)),
    extra = Math.min(rest.length, 128 - choices.size)
  for (let i = 0; i < extra; i++) choices.add(rest[Math.floor((i * rest.length) / extra)].id)
  const ids = [...choices]
  const phrases = ids.map((id) => candidateText(e, id))
  return { ids, phrases }
}

export function candidateText(e: Evaluation, id: string) {
  const n = e.nodes.get(id)!
  const excerpts = n.refs
    .slice(0, 3)
    .map(({ doc, index }) => e.byId.get(doc)!.entries[index].quote)
    .join(' • ')
  return (excerpts.includes(n.label) ? excerpts : n.label + ' : ' + excerpts).slice(0, 1600)
}
