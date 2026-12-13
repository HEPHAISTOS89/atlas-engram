// Second implementation. Don't call the edge recognizer, company registry,
// catalog, or planner here. Reassemble the chain from the submitted citations;
// compare exact lines, direction, endpoints and the answer that the user sees.
import type { Evaluation, Run, Ref } from '../model.ts'
import type { Target } from './ownership.ts'
import { readOriginals } from './original.ts'

type Proposal = Pick<Run, 'cited' | 'report' | 'answer' | 'status'>
const clean = (s: string) =>
  s.normalize('NFKC').trim().replace(/\.$/, '').replace(/\s+/g, ' ').toLowerCase()
const edgeForms = [
  [' is a trading name of ', 'Trading name', false],
  [' is an alias of ', 'Trading name', false],
  [' trades as ', 'Trading name', true],
  [' is also known as ', 'Trading name', true],
  [' is a wholly owned subsidiary of ', 'Parent company', false],
  [' is a wholly-owned subsidiary of ', 'Parent company', false],
  [' is a subsidiary of ', 'Parent company', false],
  [' is wholly owned by ', 'Parent company', false],
  [' is the parent company of ', 'Parent company', true],
  [' owns 100% of ', 'Parent company', true],
] as const
function decode(text: string) {
  for (const suffix of [' has no parent company', ' is the ultimate parent company']) {
    if (text.endsWith(suffix))
      return { from: clean(text.slice(0, -suffix.length)), to: '', title: 'Group boundary' }
  }
  for (const [marker, title, reverse] of edgeForms) {
    const sides = text.split(marker)
    if (sides.length !== 2) continue
    if (reverse) sides.reverse()
    return { from: clean(sides[0]), to: clean(sides[1]), title }
  }
}
function physical(e: Evaluation, r: Ref) {
  const doc = e.byId.get(r.doc),
    entry = doc?.entries[r.index]
  if (!doc || !entry || e.state.get(doc.id) !== 'Available') return
  const loc = /^(?:Page (\d+) · )?Line (\d+)$/.exec(entry.locator)
  if (!loc) return
  const raw = doc.text.split('\f')[Number(loc[1] || 1) - 1]?.split('\n')[Number(loc[2]) - 1]?.trim()
  if (!raw || raw !== entry.quote.trim()) return
  return decode(clean(raw))
}
export function auditOwnership(e: Evaluation, target: Target, proposal: Proposal) {
  if (proposal.status !== 'Derived') return true
  let here = clean(target.entity),
    parents = 0,
    terminal = false
  const seen = new Set<string>(),
    covered = new Set<string>()
  let figure = ''
  const key = (r: Ref) => r.doc + '\0' + r.index
  for (const step of proposal.report || []) {
    if (
      !step.refs.length ||
      step.kind !== 'fact' ||
      figure ||
      new Set(step.refs.map(key)).size !== step.refs.length
    )
      return false
    for (const r of step.refs) covered.add(key(r))
    if (terminal) {
      if (!target.metric || !target.year) return false
      const reader = readOriginals(e, step.refs)
      if (!reader.ok || reader.cells !== step.refs.length) return false
      for (const r of step.refs) {
        const d = e.byId.get(r.doc)!,
          x = d.entries[r.index]
        if (typeof x.value !== 'number' || !x.unit || !['USD', 'CAD', 'GBP', 'EUR'].includes(x.unit))
          return false
        const owner =
          d.note?.match(/\bentity: ([^·]+?)(?: · |\. Citations|\. Extracted|$)/i)?.[1] ||
          d.title.split(' · ')[0]
        if (clean(owner) !== here || clean(x.entity || '') !== here || x.period !== 'FY' + target.year)
          return false
        const accepted: Record<string, RegExp> = {
          revenue: /^(?:total |net )?(?:revenues?|sales)$/,
          'net income': /^(?:consolidated )?(?:net income|net earnings|net profit)$/,
          'operating income': /^(?:operating income|operating profit|income from operations)$/,
        }
        const label = x.quote
          .trim()
          .replace(/^"/, '')
          .split(/[",;\t|]|\s+(?=(?:\d|\$|\())/)[0]
          .trim()
        if (!accepted[clean(target.metric)]?.test(clean(label))) return false
        if (clean(step.title) !== clean(target.metric + ' · FY' + target.year)) return false
        if (
          !step.body.startsWith(x.unit + ' ') ||
          step.body.slice(4) !== x.value.toLocaleString('en-US', { maximumFractionDigits: 12 }) ||
          Number(step.body.slice(4).replaceAll(',', '')) !== x.value
        )
          return false
        figure = step.title + ': ' + step.body
      }
    } else {
      if (seen.has(here)) return false
      seen.add(here)
      const link = physical(e, step.refs[0])
      if (!link || !link.from || link.from !== here || link.title !== step.title) return false
      if (
        step.refs.some((r) => {
          const x = physical(e, r)
          return !x || x.from !== link.from || x.to !== link.to || x.title !== link.title
        })
      )
        return false
      if (link.title === 'Group boundary') {
        if (clean(step.body) !== here + ' has no higher reported parent') return false
        terminal = true
      } else {
        if (!link.to || seen.has(link.to) || clean(step.body) !== here + ' → ' + link.to) return false
        here = link.to
        if (link.title === 'Parent company') {
          parents++
          terminal = target.direct
        }
      }
    }
  }
  if (
    !terminal ||
    !parents ||
    covered.size !== proposal.cited.length ||
    new Set(proposal.cited.map(key)).size !== covered.size ||
    proposal.cited.some((r) => !covered.has(key(r)))
  )
    return false
  if (target.metric) return !!figure && clean(proposal.answer) === clean(here + ' · ' + figure)
  return (
    clean(proposal.answer) ===
    clean(here + ' is the ' + (target.direct ? 'direct' : 'ultimate') + ' parent of ' + target.entity)
  )
}
