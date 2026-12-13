import { issuerProof } from './issuerProof.ts'
import { entryKey, unique } from '../model.ts'
import type { Evaluation, Ref } from '../model.ts'
import { line, unavailable, type Draft, type Stage } from './results.ts'

// This is a search operator, never a new fact. Independent top-K results can
// splice three different issuers into a convincing story. Instead, intersect
// event clues inside a single filing and expose the matching passages.
const groups = [
  ['sale', 'sold', 'sells', 'selling', 'divestment', 'divested', 'divestiture'],
  [
    'up',
    'increase',
    'increased',
    'increasing',
    'jumped',
    'jump',
    'rose',
    'rise',
    'rising',
    'surge',
    'surging',
    'surged',
    'grew',
  ],
  [
    'down',
    'decrease',
    'decreased',
    'decreasing',
    'declined',
    'decline',
    'declining',
    'fell',
    'fall',
    'falling',
    'dropped',
    'drop',
  ],
  ['repurchase', 'buyback', 'repurchases', 'repurchased'],
  ['acquisition', 'purchase', 'acquired', 'bought'],
  ['earnings', 'profit', 'profits'],
  ['merger', 'merged', 'merge'],
  ['constrained', 'limited', 'restricted', 'constrains', 'constrain'],
  ['launched', 'launch', 'launches'],
  ['factory', 'plant', 'factories', 'plants'],
  ['exports', 'export', 'exported'],
]
const synonym = new Map(groups.flatMap((g) => g.map((term) => [term, g[0]] as const)))
const omit = new Set(
  'a about across achieved achieving after although amid an announced announcing approximately as at be before being big by capitalized company continued continues create created despite did during executed experienced expected faced firstever flagship for from generating had has in is it its issue issues landmark major massive new of on one or our over posted recorded remained remains reported reporting saw simultaneously significant still substantial that the their this through to transformative was were when which with year yoy years'.split(
    ' ',
  ),
)
function tokens(text: string) {
  return unique(
    (
      text
        .toLowerCase()
        .normalize('NFKC')
        .replace(/\bnet (?:income|profit)\b/g, 'earnings')
        .replace(/\bafter[- ]tax\b/g, 'aftertax')
        .replace(/\byear[- ]over[- ]year\b/g, 'yoy')
        .match(/[\p{L}\d]+/gu) || []
    )
      .filter((t) => !omit.has(t))
      .map((t) => synonym.get(t) || t),
  )
}
const negative =
  /\b(?:not|no|neither|never|denied|denies|without|cancelled|canceled|withdrawn|retracted|failed to|rumou?red|rejected)\b|n['’]t\b/i
const forecast =
  /\b(?:forecasts?|forecasted|expects?|expected|projected|projections?|proposed|planning|plans?|will|would|may|might|could|anticipated|intends?|targets?|outlook|guidance)\b/i
function parse(q: string) {
  // Leave ordinary metric and comparative questions to the typed planner.
  const event = q
    .trim()
    .match(
      /^which (?:[\w’'&-]+ ){0,9}(?:bank|firm|company|group|producer|operator|manufacturer|business|issuer|platform|retailer|miner|airline)\s+(.+)$/i,
    )?.[1]
  if (!event || /\b(?:more than|less than|faster than|percentage points|or|except)\b/i.test(event)) return
  const parts = event
    .split(/\s*(?:[,;]\s*|\b(?:and|yet|but|while|whereas|although)\b\s*)+/i)
    .filter(Boolean)
  if (parts.length < 2 || parts.length > 6) return
  const clues = parts.map((text) => ({
    words: tokens(text),
    projected: forecast.test(text),
    required: tokens(text.match(/\b(?:[A-Z][A-Z0-9]+|[A-Z][a-z]{2,}|\d+)\b/g)?.join(' ') || ''),
  }))
  return { negated: negative.test(event), clues }
}
type Support = { id: string; ref: Ref; hits: string[]; score: number }
function search(e: Evaluation, clues: NonNullable<ReturnType<typeof parse>>['clues']) {
  const candidates = new Map<string, { name: string; bundle: Support[] }>()
  for (const doc of e.available) {
    const groups = new Map<string, (Support | undefined)[]>()
    for (const [index, entry] of doc.entries.entries()) {
      const name = entry.entity
      if (!name || negative.test(entry.quote)) continue
      const subject = entry.quote.match(
        /^((?:[A-Z][\p{L}&-]* ){1,4}(?:Co|Corp|Inc|LLC|plc|Ltd|Limited|Corporation))\.?(?=[\s’'])/u,
      )
      if (
        subject &&
        subject[1].replace(/\s+\S+$/, '').toLowerCase() !== name.toLowerCase() &&
        subject[1].toLowerCase() !== name.toLowerCase()
      )
        continue
      const id = entryKey(doc, index),
        node = e.nodes.get(id)
      if (
        !node ||
        node.status !== 'Reported' ||
        node.hypothetical ||
        !node.refs.some((r) => r.doc === doc.id && r.index === index)
      )
        continue
      const seen = new Set(tokens(entry.quote))
      const best = groups.get(name) ?? clues.map(() => undefined)
      clues.forEach(({ words, required, projected }, i) => {
        if (!projected && forecast.test(entry.quote)) return
        if (required.some((t) => !seen.has(t))) return
        if ((words.includes('up') && seen.has('down')) || (words.includes('down') && seen.has('up'))) return
        const hits = words.filter((t) => seen.has(t))
        if (hits.length < Math.min(3, words.length) || hits.length / words.length < 0.55) return
        const score = hits.length / words.length - 0.015 * Math.min(1, entry.quote.length / 500)
        if (score > (best[i]?.score ?? 0)) best[i] = { id, ref: { doc: doc.id, index }, hits, score }
      })
      groups.set(name, best)
    }
    for (const [name, matches] of groups) {
      if (!matches.every((s): s is Support => s !== undefined)) continue
      if (new Set(matches.map((s) => s.id)).size < 2) continue
      if (
        matches.reduce((n, s) => n + s.hits.length, 0) <
        clues.reduce((n, c) => n + c.words.length, 0) * 0.7
      )
        continue
      const key = name.toLowerCase()
      const score = (list: Support[]) => list.reduce((n, s) => n + s.score, 0)
      if (score(matches) > score(candidates.get(key)?.bundle || []))
        candidates.set(key, { name, bundle: matches })
    }
  }
  return [...candidates.values()]
}
export function identityInquiry(e: Evaluation, q: string, stage: Stage): Draft | undefined {
  const parsed = parse(q)
  if (!parsed) return
  const { negated, clues } = parsed
  if (negated || clues.some((c) => c.words.length < 2))
    return unavailable('The event clues are ambiguous or negated. Ask for one event at a time.')
  const found = stage(
    'Issuer search',
    () => search(e, clues),
    (a) =>
      a.length +
      ' issuers with overlapping terms for all ' +
      clues.length +
      ' clues in a single filing. Keyword evidence only.',
  )
  if (found.length !== 1)
    return unavailable(
      found.length
        ? 'Several issuers match these clues. Narrow the question.'
        : 'No single filing supports a candidate across all clues.',
    )
  const { name, bundle } = found[0]
  const supported = stage(
    'Evidence join',
    () => issuerProof(e, q, name, bundle[0].ref.doc),
    (r) =>
      r
        ? r.report.length + ' predicates grounded; membership and periods checked when requested.'
        : 'Insufficient structured evidence. Keep as a lead.',
  )
  if (supported) return supported
  return {
    status: 'Matches',
    answer: 'Candidate: ' + name + '. Check the excerpts. Word matches do not establish every condition.',
    selected: unique(bundle.map((x) => x.id)),
    report: bundle.map(({ ref, hits }, i) =>
      line(
        'quote',
        'Clue ' + (i + 1) + ' · ' + hits.length + '/' + clues[i].words.length + ' terms',
        e.byId.get(ref.doc)!.entries[ref.index].quote,
        [ref],
      ),
    ),
  }
}
