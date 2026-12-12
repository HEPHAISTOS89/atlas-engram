import * as v from 'valibot'
import { entryKey, makeProject, uid, validDate, type Source, type Project } from './model.ts'

const txt = (limit: number) => v.pipe(v.string(), v.maxLength(limit))
const label = v.pipe(txt(1024), v.nonEmpty())
const date = v.pipe(txt(10), v.check(validDate))
const stamp = v.pipe(txt(32), v.isoTimestamp())
const count = v.pipe(v.number(), v.integer(), v.minValue(0))
const opt = v.optional
const entry = v.object({
  label,
  value: v.union([txt(4096), v.pipe(v.number(), v.finite())]),
  unit: opt(txt(100)),
  quote: txt(16384),
  locator: txt(1024),
  prose: opt(v.boolean()),
  entity: opt(txt(160)),
  metric: opt(label),
  period: opt(txt(64)),
  increment: opt(v.pipe(v.number(), v.finite(), v.minValue(1), v.maxValue(1e12))),
  assertion: opt(v.picklist(['polarity', 'measure', 'statement'])),
})
const doc = v.object({
  id: label,
  title: label,
  format: txt(128),
  owners: v.pipe(v.array(label), v.maxLength(256)),
  valid: date,
  known: date,
  ingested: opt(stamp),
  department: opt(label),
  until: opt(v.union([date, v.literal('')])),
  replaces: opt(txt(1024)),
  url: opt(
    v.pipe(
      txt(2048),
      v.check((value) => {
        try {
          const u = new URL(value)
          return u.protocol === 'https:' && !u.username && !u.password
        } catch {
          return false
        }
      }),
    ),
  ),
  entries: v.pipe(v.array(entry), v.minLength(1), v.maxLength(6000)),
  text: txt(1_200_000),
})
const pair = v.tuple([label, label])
const rule = v.object({
  id: label,
  label,
  inputs: pair,
  inputLabels: opt(pair),
  op: v.picklist([
    'difference',
    'sum',
    'change',
    'ratio',
    'share',
    'average',
    'days',
    'greater',
    'atLeast',
    'equal',
    'all',
  ]),
})
const scope = v.object({
  valid: date,
  known: date,
  excluded: v.array(label),
  absent: v.array(label),
  recorded: opt(date),
  handoffs: opt(v.array(v.object({ doc: label, owner: label }))),
  intervention: opt(
    v.object({
      field: label,
      value: v.pipe(v.number(), v.finite()),
      action: v.picklist(['replace', 'dispute']),
    }),
  ),
})
const frame = v.object({ documents: count, formulas: count, at: stamp, scope })
const organization = v.object({
  teams: v.record(label, v.pipe(v.array(label), v.maxLength(5000))),
  projects: v.pipe(
    v.array(v.object({ name: label, roots: v.pipe(v.array(label), v.maxLength(250)) })),
    v.maxLength(500),
  ),
})
const archive = v.object({
  organization: opt(organization),
  title: label,
  focus: txt(1024),
  question: txt(2000),
  docs: v.pipe(v.array(doc), v.maxLength(8000)),
  rules: v.pipe(v.array(rule), v.maxLength(4000)),
  snapshots: v.pipe(v.array(v.object({ ...frame.entries, title: label })), v.maxLength(5000)),
  runs: v.pipe(v.array(v.object({ ...frame.entries, question: txt(2000) })), v.maxLength(5000)),
})

// An archive is untrusted data, never a way to import a trusted answer, a public
// origin flag, a live ID, an external credential, or code. A new project gets
// its own namespace. Reports become replayable bookmarks, not certified claims.
export function recover(text: string): Project {
  if (text.length > 32 * 1024 * 1024) throw Error('Archive exceeds the 32 MiB recovery limit.')
  const parsed = v.safeParse(archive, JSON.parse(text), { abortEarly: true })
  if (!parsed.success)
    throw Error(
      'Unsupported ATLAS archive at ' +
        (parsed.issues[0].path || []).map((x) => String(x.key)).join('.') +
        '. Nothing imported.',
    )
  const x = parsed.output
  let entries = 0
  const seen = new Map<string, string>(),
    nodes = new Set<string>()
  const docs: Source[] = x.docs.map((d) => {
    entries += d.entries.length
    if (
      entries > 24000 ||
      !d.id.startsWith('d:') ||
      seen.has(d.id) ||
      (d.until && d.until <= d.valid) ||
      (d.replaces && (!seen.has(d.replaces) || seen.get(d.replaces)! > d.known))
    )
      throw Error('Inconsistent or oversized source history.')
    seen.set(d.id, d.known)
    const record: Source = {
      ...d,
      origin: 'Imported',
      note: 'Restored copy. Check its contents against the original before relying on it.',
    }
    d.entries.forEach((_, i) => nodes.add(entryKey(record, i)))
    return record
  })
  // Explicit observations may be missing (an honest Unknown). Formula dependencies, by contrast, must already exist.
  const depth = new Map<string, number>()
  for (const r of x.rules) {
    if (
      nodes.has(r.id) ||
      !r.id.startsWith('r:') ||
      r.inputs.some((id) => !nodes.has(id) && !/^f:.+/.test(id))
    )
      throw Error('Invalid formula order or dependency.')
    const rank = 1 + Math.max(...r.inputs.map((id) => depth.get(id) || 0))
    if (rank > 128) throw Error('Formula chain is too deep to restore.')
    depth.set(r.id, rank)
    nodes.add(r.id)
  }
  if (x.organization) {
    const roster = Object.values(x.organization.teams)
    const people = new Set(docs.flatMap((d) => d.owners))
    if (
      roster.length > 500 ||
      roster.flat().length > 10000 ||
      roster.some((t) => !t.length || t.some((name) => !people.has(name))) ||
      x.organization.projects.some(
        (project) => !project.roots.length || project.roots.some((id) => !nodes.has(id)),
      )
    )
      throw Error('Invalid organizational directory.')
  }
  if (x.focus && !nodes.has(x.focus) && !seen.has(x.focus)) throw Error('Unknown starting point.')
  const snapshots = [
    ...x.snapshots,
    ...x.runs.map((r) => ({ ...r, title: 'Revisit · ' + r.question.slice(0, 124) })),
  ].map((s) => {
    if (
      s.documents > docs.length ||
      s.formulas > x.rules.length ||
      s.scope.excluded.some((i) => !seen.has(i)) ||
      s.scope.handoffs?.some((h) => !seen.has(h.doc))
    )
      throw Error('Invalid snapshot horizon.')
    return { ...s, id: uid() }
  })
  return {
    ...makeProject(uid(), x.title.slice(0, 60) + ' · Restored', x.question),
    focus: x.focus,
    organization: x.organization,
    docs,
    rules: x.rules,
    snapshots,
    tips: [...new Set(x.runs.map((r) => r.question))].slice(0, 4),
  }
}
