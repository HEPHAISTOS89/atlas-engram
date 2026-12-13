import { corporateEdge } from './analysis/ownership.ts'
import { references } from './analysis/links.ts'
import { normalize, unique, type Evaluation, type Finding, type Ref } from './model.ts'

// A view over the same immutable source IDs. Groupings only describe
// metadata and explicit mentions; they are not asserted causes, endorsements
// or evidence that a custodian has private knowledge.
export type Topic =
  | 'Custodian'
  | 'Entity'
  | 'Team'
  | 'Measure'
  | 'Period'
  | 'Disclosure'
  | 'Decision'
  | 'Speaker'
  | 'Reference'
export type Hub = { id: string; name: string; type: Topic; docs: Map<string, Ref[]> }
const idOf = (kind: Topic, name: string) => 'x:' + kind + ':' + normalize(name)
const cache = new WeakMap<Evaluation, ReturnType<typeof collect>>()
function collect(e: Evaluation) {
  const hubs = new Map<string, Hub>()
  const links = new Map<string, Set<string>>()
  const add = (doc: string, type: Topic, raw?: string, index?: number) => {
    const name = raw?.trim()
    if (!name || name.length > 140) return
    const id = idOf(type, name)
    if (!hubs.has(id)) hubs.set(id, { id, name, type, docs: new Map() })
    const hub = hubs.get(id)!
    if (!hub.docs.has(doc)) {
      hub.docs.set(doc, [])
      if (!links.has(doc)) links.set(doc, new Set())
      links.get(doc)!.add(id)
    }
    if (index !== undefined) hub.docs.get(doc)!.push({ doc, index })
  }
  const resolve = references(e)
  const absent = new Set(e.scope.absent)
  for (const d of e.available) {
    for (const name of unique([
      ...d.owners,
      ...(e.scope.handoffs || []).filter((h) => h.doc === d.id).map((h) => h.owner),
    ]))
      if (!absent.has(name)) add(d.id, 'Custodian', name)
    add(d.id, 'Team', d.department)
    add(d.id, 'Disclosure', d.known)
    d.entries.forEach((entry, i) => {
      if (entry.prose)
        for (const target of resolve(entry.quote))
          if (target.id !== d.id) {
            add(d.id, 'Reference', target.title, i)
            add(target.id, 'Reference', target.title)
          }
      const edge = entry.prose && corporateEdge(entry.quote)
      if (edge) {
        add(d.id, 'Entity', edge.from, i)
        add(d.id, 'Entity', edge.to, i)
      }
      add(d.id, 'Entity', entry.entity, i)
      if (entry.assertion === 'measure') add(d.id, 'Measure', entry.metric, i)
      if (entry.period) add(d.id, 'Period', entry.period, i)
      if (entry.assertion === 'polarity') add(d.id, 'Decision', entry.label, i)
      const speaker = /^([\p{Lu}][\p{L}.'’-]+(?: [\p{Lu}][\p{L}.'’-]+){1,3}):\s*/u.exec(entry.quote)?.[1]
      if (speaker && /\b(?:transcript|call|minutes|interview)\b/i.test(d.title))
        add(d.id, 'Speaker', speaker, i)
    })
  }
  return { hubs, links }
}
export function relations(e: Evaluation) {
  if (!cache.has(e)) cache.set(e, collect(e))
  return cache.get(e)!
}
export const description = (type: Topic) =>
  ({
    Entity: 'Named in a record or supplied by the importer.',
    Measure: 'Sources with an observation of this measure. Values may cover different periods.',
    Period: 'Sources with a claim about this period. The publication date can differ.',
    Team: 'The department listed for these sources.',
    Custodian: 'Shared custody metadata, not a claim about undocumented expertise.',
    Decision: 'Decision records, including opposing accounts if present.',
    Disclosure: 'Source availability, not the date of events described.',
    Reference: 'An explicit local title reference, not an endorsement or a verified claim.',
    Speaker: 'Attributed line or speaker heading. Verify against the transcript.',
  })[type]
export function topics(e: Evaluation, id: string) {
  const { hubs, links } = relations(e)
  const docs = e.nodes.get(id)?.sources ?? [id]
  const result = new Set<string>()
  for (const doc of docs) for (const k of links.get(doc) || []) result.add(k)
  return [...result]
    .filter((k) => id !== k)
    .map((k) => hubs.get(k)!)
    .sort((a, b) => b.docs.size - a.docs.size || a.name.localeCompare(b.name))
}
export function topicView(e: Evaluation, id: string): Evaluation {
  const hub = relations(e).hubs.get(id)
  if (!hub) return e
  const sources = [...hub.docs.keys()]
  const node: Finding = {
    id,
    label: hub.name,
    status: 'Derived',
    value: sources.length,
    unit: sources.length === 1 ? 'record' : 'records',
    refs: [...hub.docs.values()].flat(),
    sources,
    reason: hub.type + ' · ' + description(hub.type),
  }
  return { ...e, nodes: new Map(e.nodes).set(id, node) }
}
