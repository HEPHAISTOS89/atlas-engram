import { terms } from '../search.ts'
import type { Evaluation, Hit } from '../model.ts'

// Use the actual stored passage, including words omitted from the 62-character
// display label. Never enumerate hidden documents. Each view owns its index.
function build(e: Evaluation) {
  const postings = new Map<string, string[]>()
  const sizes = new Map<string, number>()
  for (const n of e.nodes.values()) {
    if (!n.id.startsWith('t:') || !n.refs.length) continue
    const r = n.refs[0]
    if (e.state.get(r.doc) !== 'Available') continue
    const x = e.byId.get(r.doc)!.entries[r.index]
    if (!x.prose) continue
    const tokens = terms(x.quote)
    sizes.set(n.id, tokens.length)
    for (const t of tokens) {
      const ids = postings.get(t)
      if (ids) ids.push(n.id)
      else postings.set(t, [n.id])
    }
  }
  return { postings, sizes }
}
const cache = new WeakMap<Evaluation, ReturnType<typeof build>>()
export function passageRank(e: Evaluation, query: string) {
  const keys = terms(query).slice(0, 32)
  if (!keys.length) return []
  if (!cache.has(e)) cache.set(e, build(e))
  const { postings, sizes } = cache.get(e)!
  const score = new Map<string, number>()
  let total = 0
  for (const token of keys) {
    const ids = postings.get(token)
    if (!ids) continue
    const weight = Math.log((sizes.size + 1) / (ids.length + 0.5))
    total += weight
    for (const id of ids) score.set(id, (score.get(id) || 0) + weight)
  }
  return [...score]
    .map(([id, s]) => ({
      id,
      coverage: s / total,
      score: s / total / Math.pow(1 + sizes.get(id)! / 45, 0.32),
    }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

// Reranking never creates a claim. Recover strong body matches even if the
// semantic provider is offline. Missing hits may only become cited leads.
export function rerank(e: Evaluation, query: string, base: Hit[]) {
  // For small sets already covered by the dense pass, leave hybrid ranks
  // alone. Counting every lexical match twice can demote a strong semantic
  // match. Rescue absent witnesses, full-size collections or offline runs.
  const exhaustive = e.nodes.size <= 128 && base.some((h) => h.neural !== undefined)
  const body = passageRank(e, query)
  if (!body.length) return base
  const ranked = new Map(base.map((x) => [x.id, x]))
  for (const h of body.slice(0, 160)) {
    const old = ranked.get(h.id)
    if ((old && exhaustive) || (!old && h.coverage < 0.48)) continue
    const prior = old || { id: h.id, score: 0, lexical: 0, concept: 0, link: 0 }
    ranked.set(h.id, { ...prior, score: prior.score + 0.16 * h.score })
  }
  return [...ranked.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
