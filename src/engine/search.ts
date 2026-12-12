import { clip, normalize, unique } from './model.ts'
import type { Evaluation, Finding, Hit } from './model.ts'
import { linked } from './evidence.ts'

const stops = new Set(
  'a an the and for of to as from than between in on at by with be this that which where when what is was are were will can did do show tell me has have how much many our their before after please find calculate any does us we during i it there about versus vs difference compare plus minus divided'.split(
    ' ',
  ),
)
const lexicon = [
  ['revenue', 'sales', 'turnover', 'revenues'],
  ['growth', 'grew', 'gain', 'increase', 'change', 'rose', 'rise', 'increased', 'grow', 'grew', 'faster'],
  ['income', 'profit', 'earnings', 'profits'],
  ['budget', 'funding', 'allocation', 'grant'],
  ['staff', 'team', 'people', 'owners', 'custodians'],
  ['trial', 'experiment', 'test', 'run', 'sample'],
  ['type', 'types', 'typescript', 'ts'],
  ['conflict', 'dispute', 'incompatible', 'conflicting', 'contradiction', 'contradictions', 'disputed'],
  ['approved', 'cleared', 'accepted', 'authorized', 'eligible'],
  ['power', 'output', 'wattage'],
  ['latency', 'delay', 'elapsed', 'duration'],
  ['fell', 'decline', 'decrease', 'drop'],
  ['spend', 'spending', 'expenditure', 'cost', 'expenses', 'costs'],
  ['deadline', 'due', 'expiry', 'expires'],
]
const aliases = new Map(lexicon.flatMap((group) => group.map((word) => [word, group[0]] as const)))
export function terms(text: string): string[] {
  const clean = normalize(text)
    .replace(/\bfy\s?(\d{4})/g, '$1')
    .replace(/\br\s*&\s*d\b|research and development/g, 'research')
    .replace(/\bv(\d+\.)/g, '$1')
    .replace(/(\d),(\d{3})/g, '$1$2')
  return unique(clean.match(/\d+(?:\.\d+)+|[\p{L}\p{N}]+/gu)?.filter((t) => !stops.has(t)) || [])
}
export const concepts = (tokens: string[]) => unique(tokens.map((t) => aliases.get(t) || t))
type IndexItem = {
  id: string
  tf: Map<string, number>
  length: number
  concepts: Set<string>
  title: string
}
export function index(e: Evaluation) {
  const df = new Map<string, number>()
  const entries: IndexItem[] = []
  let size = 0
  for (const n of e.nodes.values()) {
    const label = terms(n.label)
    const tf = new Map<string, number>()
    let length = 0
    const add = (xs: string[], weight: number) =>
      xs.forEach((term) => {
        tf.set(term, (tf.get(term) || 0) + weight)
        length += weight
      })
    add(label, 3)
    add(
      terms(
        (n.rule?.question || '') +
          ' ' +
          (n.status === 'Conflict' ? 'conflict' : '') +
          ' ' +
          (n.rule?.note || ''),
      ),
      1.5,
    )
    if (n.rule) add(terms(n.rule.inputs.map((id) => e.nodes.get(id)?.label).join(' ')), 0.5)
    if (n.value != null) add(terms(String(n.value) + ' ' + n.unit), 1.4)
    add(
      terms(
        n.sources
          .slice(0, 6)
          .map((id) => e.byId.get(id)!.title)
          .join(' '),
      ),
      0.4,
    )
    for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1)
    const c = new Set(concepts([...tf.keys()]))
    size += length
    entries.push({ id: n.id, tf, length, concepts: c, title: normalize(n.label) })
  }
  return { df, entries, avg: size / entries.length || 1 }
}
// A small sparse concept vector expands a curated lexicon. A single graph
// hop ranks corroborating evidence. Neither signal is presented as an LLM.
export function retrieve(e: Evaluation, query: string, idx = index(e)): Hit[] {
  const tokens = terms(query),
    c = concepts(tokens)
  if (!tokens.length)
    return idx.entries
      .filter((x) => x.title === normalize(query))
      .map((x) => ({ id: x.id, score: 1, lexical: 1, concept: 1, link: 0 }))
  const { df, entries, avg } = idx
  const idf = (t: string) =>
    Math.log(1 + (entries.length - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5))
  const max = tokens.reduce((sum, t) => sum + idf(t) * 2.2, 0)
  const direct = new Map<string, Hit>()
  const normalized = normalize(query).replace(/[?.!]+$/, '')
  for (const item of entries) {
    let bm = 0,
      overlap = 0
    for (const t of tokens) {
      const freq = item.tf.get(t) || 0
      if (freq) bm += (idf(t) * freq * 2.2) / (freq + 1.2 * (0.25 + (0.75 * item.length) / avg))
    }
    for (const t of c) if (item.concepts.has(t)) overlap++
    if (!overlap && !bm) continue
    const lexical = bm / max
    const concept = overlap / Math.sqrt(c.length * item.concepts.size)
    const phrase =
      normalized === item.title ? 0.85 : item.title.length >= 3 && normalized.includes(item.title) ? 0.2 : 0
    direct.set(item.id, {
      id: item.id,
      lexical,
      concept,
      link: 0,
      score: 0.57 * lexical + 0.43 * concept + phrase,
    })
  }
  const ranked: Hit[] = []
  for (const hit of direct.values()) {
    const n = e.nodes.get(hit.id)!
    let link = 0
    if (n.rule || e.downstream.has(hit.id)) {
      for (const id of linked(e, n.id)) link = Math.max(link, direct.get(id)?.score || 0)
    }
    ranked.push({ ...hit, link, score: hit.score + 0.12 * link })
  }
  return ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
export function aligns(n: Finding, query: string): boolean {
  const input = concepts(terms(query))
  if (n.id.startsWith('f:') && normalize(query) === normalize(n.label)) return true
  const descriptor = concepts(terms(n.label + ' ' + (n.rule?.question || '')))
  if (!input.length || !descriptor.length) return false
  if (n.refs.length && !n.id.startsWith('f:')) return false
  if (input.some((t) => !descriptor.includes(t))) return false
  return (
    descriptor.every((t) => input.includes(t)) ||
    normalize(query).includes(normalize(n.label)) ||
    (n.rule?.question != null && normalize(n.rule.question) === normalize(query))
  )
}

export function shortExcerpt(raw: string, query: string, limit = 230) {
  if (raw.length <= limit) return raw
  const lower = raw.toLowerCase()
  const start =
    terms(query)
      .map((w) => lower.indexOf(w))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b)[0] || 0
  const offset = Math.max(0, start - Math.floor(limit / 3))
  return (offset ? '…' : '') + clip(raw.slice(offset), limit)
}
