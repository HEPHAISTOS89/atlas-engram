// Documents and formulas are append-only. A frame pins *both* input horizons,
// so a late/backdated import cannot mutate a saved historical investigation.
export type Origin = 'Public' | 'Synthetic' | 'Imported'
export type Entry = {
  label: string
  value: string | number
  unit?: string
  quote: string
  locator: string
  prose?: boolean
  entity?: string
  metric?: string
  period?: string
  increment?: number
  assertion?: 'polarity' | 'measure' | 'statement'
}
export type Source = {
  id: string
  title: string
  origin: Origin
  format: string
  owners: string[]
  valid: string
  known: string
  ingested?: string
  department?: string
  until?: string
  replaces?: string
  url?: string
  note?: string
  entries: Entry[]
  text: string
}
export type Op =
  | 'difference'
  | 'sum'
  | 'change'
  | 'ratio'
  | 'share'
  | 'average'
  | 'days'
  | 'greater'
  | 'atLeast'
  | 'equal'
  | 'all'
export type Rule = {
  id: string
  label: string
  op: Op
  inputs: string[]
  inputLabels?: string[]
  question?: string
  yes?: string
  no?: string
  note?: string
}
export type Intervention = { field: string; action: 'replace' | 'dispute'; value: number }
export type Handoff = { doc: string; owner: string }
export type Scope = {
  valid: string
  known: string
  excluded: string[]
  absent: string[]
  intervention?: Intervention
  handoffs?: Handoff[]
  recorded?: string
}
export type Frame = { scope: Scope; documents: number; formulas: number }
export type Snapshot = Frame & { id: string; title: string; at: string }
export type Project = {
  id: string
  title: string
  domain: string
  question: string
  focus: string
  description: string
  tips: string[]
  origin: Origin
  organization?: { teams: Record<string, string[]>; projects: { name: string; roots: string[] }[] }
  docs: Source[]
  rules: Rule[]
  snapshots: Snapshot[]
  runs: Run[]
  version: number
  modified: string
}
export type Status = 'Reported' | 'Derived' | 'Conflict' | 'Unknown'
export type Finding = {
  id: string
  label: string
  status: Status
  unit: string
  value?: number | string
  sources: string[]
  reason: string
  hypothetical?: boolean
  rounded?: Ref[]
  rule?: Rule
  refs: Ref[]
}
export type Ref = { doc: string; index: number }
export type Visibility =
  | 'Available'
  | 'Withheld'
  | 'Staff loss'
  | 'Not yet known'
  | 'Not yet valid'
  | 'Not recorded'
  | 'Expired'
  | 'Superseded'
export type Evaluation = {
  scope: Scope
  docs: Source[]
  available: Source[]
  byId: Map<string, Source>
  state: Map<string, Visibility>
  nodes: Map<string, Finding>
  downstream: Map<string, string[]>
}
export type Trace = {
  channel?: 'worker' | 'local'
  files?: string[]
  actor: string
  ms: number
  detail: string
}
export type Hit = {
  id: string
  lexical: number
  concept: number
  link: number
  score: number
  neural?: number
}
export type Statement = {
  root?: string
  annualizedYears?: number
  proof?: { op: Op; label: string; value: number | string; inputs: [string | number, string | number] }[]
  series?: { label: string; start: number; end: number; percent: number }[]
  title: string
  body: string
  refs: Ref[]
  kind: 'fact' | 'calculation' | 'inference' | 'conflict' | 'gap' | 'quote'
}
export type Run = Frame & {
  report?: Statement[]
  // Suggestions never enter the graph as observed facts. A lead is only
  // meaningful against a pinned reference and the exact original string.
  leads?: (Ref & { from: number; to: number; margin: number })[]
  hypothesis?: { claim: string; assessed: number; available: number }
  challenges?: {
    kind: 'withdrawal' | 'chronology'
    scenario: Scope
    changed: string[]
    trials: number
    effect?: 'answer' | 'support' | 'blocked'
  }[]
  id: string
  at: string
  question: string
  steps: Trace[]
  elapsed: number
  status: Status | 'Matches'
  answer: string
  cited: Ref[]
  results: Hit[]
  selected: string[]
  formula?: string
  signature: string
  candidates: number
}
export const today = () => new Date().toISOString().slice(0, 10)
export const cleared = (): Scope => ({ known: '', valid: '', absent: [], excluded: [] })
export const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
export const key = (s: string) => 'f:' + normalize(s)
export const entryKey = (doc: Source, index: number) =>
  doc.entries[index].prose ? 't:' + doc.id + '/' + index : key(doc.entries[index].label)
export function frame(p: Project, scope: Scope): Frame {
  return {
    scope: { ...scope, known: scope.known || today(), valid: scope.valid || today() },
    documents: p.docs.length,
    formulas: p.rules.length,
  }
}
export function rewind(p: Project, slice: Frame): Project {
  return { ...p, docs: p.docs.slice(0, slice.documents), rules: p.rules.slice(0, slice.formulas) }
}
export function makeProject(id: string, title: string, question = ''): Project {
  return {
    id,
    title,
    question,
    domain: 'Personal case',
    description: '',
    focus: '',
    origin: 'Imported',
    tips: [],
    docs: [],
    rules: [],
    snapshots: [],
    runs: [],
    version: 0,
    modified: '',
  }
}
export const dateText = (iso: string) =>
  new Date((iso || today()).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
export const unique = <T>(xs: T[]) => [...new Set(xs)]
export const firstDefined = <T>(a: T[], fallback: T) => (a.length ? a[0] : fallback)
export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
export const validDate = (str: string) =>
  /^\d{4}-\d\d-\d\d$/.test(str) &&
  Number.isFinite(Date.parse(str)) &&
  new Date(str).toISOString().slice(0, 10) === str
export const uid = () => crypto.randomUUID()
