// A dimensioned index over *eligible* observations, not over all project documents.
// Do not collapse lookalike rows by popularity: duplicate aliases can be in dispute.
import { normalize, unique } from '../model.ts'
import type { Evaluation, Finding } from '../model.ts'

const ordinals = ['first', 'second', 'third', 'fourth']
export const phrase = (s: string) =>
  normalize(s)
    .replace(/\bchief financial officer\b/g, 'cfo')
    .replace(/\bchief executive officer\b/g, 'ceo')
    .replace(/['’]s\b/g, '')
    .replace(/\b(?:r\s*(?:&|and|\+)\s*d|research\s*(?:&|\+)\s*development)\b/g, 'research and development')
    .replace(/\bfy\s?(\d{4})\b/g, '$1')
    .replace(/\b(first|second|third|fourth)[- ]quarter\b/g, (_, word) => 'q' + (1 + ordinals.indexOf(word)))
    .replace(/[^\p{L}\p{N}%]+/gu, ' ')
    .trim()

// These are vocabulary equivalents, not a registry of companies or permitted questions.
// Generic fields retain their own data-derived names even when absent from this lexicon.
const families = [
  [
    'R&D',
    'research',
    'research and development expenses',
    'research and development expense',
    'research and development spending',
    'research and development expenditures',
    'research and development costs',
    'research and development spend',
    'research and development investment',
    'research spending',
    'research spend',
    'research costs',
    'research expenses',
    'research expenditures',
    'research expenditure',
    'research investments',
  ],
  [
    'Revenue',
    'revenues',
    'sales',
    'net sales',
    'total revenues',
    'total revenue',
    'turnover',
    'top line',
    'sales revenue',
    'net operating revenues',
    'operating revenues',
    'net operating revenue',
  ],
  ['Net income', 'consolidated net income', 'net earnings', 'net profit', 'net profits', 'bottom line'],
  ['Operating income', 'operating profit', 'income from operations', 'operating earnings'],
  ['Gross profit', 'gross profits'],
  ['Cash from operations', 'operating cash flow', 'cash flow from operations'],
  ['Capital expenditure', 'capital expenditures', 'capex'],
  ['Employees', 'headcount', 'number of employees'],
  ['Operating expenses', 'operating expense', 'opex'],
  ['Cost of sales', 'cost of goods sold', 'cogs'],
  [
    'Active',
    'in progress',
    'ongoing',
    'still running',
    'discontinued',
    'abandoned',
    'stopped',
    'stop',
    'inactive',
    'terminated',
    'cancelled',
    'canceled',
    'status',
  ],
  ['Approved', 'rejected', 'denied', 'approval', 'authorized'],
]
const byPhrase = new Map(families.flatMap((opts) => opts.map((option) => [phrase(option), opts] as const)))
const canonical = (s: string, polarity: boolean) => {
  const metric = byPhrase.get(phrase(s))?.[0]
  // 'Abandoned' in an arbitrary data column is not the negation of another
  // column. Only the assertion parser normalizes predicates.
  return !metric || (!polarity && ['Active', 'Approved'].includes(metric)) ? s : metric
}
export const variants = (s: string) => (byPhrase.get(phrase(s)) || [s]).map(phrase)
export const includes = (text: string, part: string) =>
  !!part && (' ' + text + ' ').includes(' ' + part + ' ')
const compact = (s: string) =>
  phrase(s).replace(/ (incorporated|inc|corporation|corp|ltd|llc|plc|limited)$/, '')
export const entityAliases = (s: string) =>
  unique([phrase(s), compact(s), phrase(s).replace(/^(project|program|initiative) /, '')]).filter(Boolean)
const year = /\b(?:fy\s*)?((?:19|20|21)\d{2})\b/i
const quarter = /\bq([1234])\b/i
function issuer(title: string) {
  // Infer an issuer for unqualified legacy filing labels only, not arbitrary filenames.
  const m = title.match(
    /^(.{1,90}?)(?:\s*[·|—]\s*|\s+)(?:fy\s*\d{4}\b|10-[kq]\b|annual report\b|earnings call\b)/i,
  )
  return m ? m[1].trim() : ''
}
export type Field = {
  entity: string
  metric: string
  year?: number
  quarter?: number
  finding: Finding
  polarity: boolean
  legal?: string
}

export function catalog(e: Evaluation): Field[] {
  const entities = new Map<string, string>(),
    metrics = new Map<string, string>()
  const canonicalName = (raw: string, map: Map<string, string>) => {
    const k = normalize(raw)
    if (!map.has(k)) map.set(k, raw)
    return map.get(k)!
  }
  const rows: Field[] = []
  for (const n of e.nodes.values()) {
    if (!n.id.startsWith('f:') || !n.refs.length) continue
    const r = n.refs[0],
      doc = e.byId.get(r.doc)!,
      x = doc.entries[r.index]
    const period = x.period || x.label
    const y = period.match(year),
      q = period.match(quarter)
    const parts = x.label
      .replace(year, '')
      .replace(quarter, '')
      .split(/\s*[·|]\s*/)
      .map((t) => t.trim())
      .filter(Boolean)
    // "2023 · Visitors", "Visitors FY2023" and "Company · Visitors FY2023" all project onto one schema.
    const metric = x.metric || parts.at(-1) || x.label
    const entity =
      x.entity || (parts.length > 1 ? parts.slice(0, -1).join(' · ') : y ? issuer(doc.title) : '')
    // Preserve an attested legal suffix. Do not drop an arbitrary word
    // after a company or infer names from unrelated organizations.
    const candidate = phrase(doc.title.split(/[·|]/)[0]).match(
      /^(.+?) (incorporated|inc|corporation|corp|ltd|llc|plc|limited)$/,
    )
    const legal = candidate && candidate[1] === phrase(entity) ? candidate[0] : undefined
    rows.push({
      legal,
      entity: canonicalName(entity, entities),
      metric: canonicalName(canonical(metric, x.assertion === 'polarity'), metrics),
      year: y ? Number(y[1]) : undefined,
      quarter: q ? Number(q[1]) : undefined,
      finding: n,
      polarity: x.assertion === 'polarity',
    })
  }
  return rows
}

type Match = { name: string; at: number; end: number; type: 'entity' | 'metric' }
export function identify(fields: Field[], text: string) {
  const found: Match[] = []
  const probe = (type: Match['type'], name: string, synonyms: string[]) => {
    for (const term of synonyms) {
      if (!term) continue
      let start = 0,
        at = -1
      while ((at = (' ' + text + ' ').indexOf(' ' + term + ' ', start)) >= 0) {
        found.push({ name, at, end: at + term.length, type })
        start = at + term.length
      }
    }
  }
  const aliases = new Map<string, Set<string>>()
  for (const f of fields) {
    const names = aliases.get(f.entity) ?? new Set(entityAliases(f.entity))
    if (f.legal) names.add(f.legal)
    aliases.set(f.entity, names)
  }
  for (const [name, names] of aliases) probe('entity', name, [...names])
  const predicates = new Set(fields.filter((f) => f.polarity).map((f) => f.metric))
  for (const s of unique(fields.map((f) => f.metric))) {
    const label = byPhrase.get(phrase(s))?.[0]
    const literalOnly = (label === 'Active' || label === 'Approved') && !predicates.has(s)
    probe('metric', s, literalOnly ? [phrase(s)] : variants(s))
  }
  // "Net income" must not accidentally select a second "Income" channel.
  const used: Match[] = []
  let ambiguous = false
  for (const m of found.sort((a, b) => b.end - b.at - (a.end - a.at))) {
    const overlap = used.find((k) => k.at < m.end && m.at < k.end)
    if (!overlap) used.push(m)
    else if (
      overlap.at === m.at &&
      overlap.end === m.end &&
      (overlap.name !== m.name || overlap.type !== m.type)
    )
      ambiguous = true
  }
  const names = (type: Match['type']) => unique(used.filter((m) => m.type === type).map((m) => m.name))
  const ordered = used.sort((a, b) => a.at - b.at)
  let rest = text
  for (const m of ordered.toReversed()) rest = rest.slice(0, m.at) + ' ' + rest.slice(m.end)
  return {
    ambiguous,
    firstMention: ordered.find((m) => m.type === 'metric')?.at,
    metrics: names('metric'),
    entities: names('entity'),
    rest: rest.trim().replace(/\s+/g, ' '),
  }
}
