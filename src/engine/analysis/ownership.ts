// Open-world entity resolution: explicit statements only. The end of a
// search is NOT a root; only a positive group-boundary statement is.
import { type Evaluation, type Ref, type Statement, entryKey, normalize, unique } from '../model.ts'
import { catalog } from './catalog.ts'
import { line, unavailable, type Draft, type Stage } from './results.ts'

export type Link = { from: string; to: string; kind: 'name' | 'parent' | 'not' | 'root' }
const legal = (s: string) => s.trim().replace(/[.]$/, '').trim()
const name = (s: string) =>
  /^[\p{L}\p{N}][\p{L}\p{N}'’ &.,-]{0,85}$/u.test(s) &&
  !/\b(?:formerly|proposed|plans?|proposals?|would|may|might|will|allegedly|expected|subject to|pending|if|unless|disputed|claims?|not|denies?|according to|because|since|as of|effective|except|through|until|acquired|merged|after|before|owns?|partly|majority|jointly|partially|no longer|unknown|either|or|and|rumored|reportedly|suggests?|could|should|alleges?|probably|intends?|possibly|believes?|according|despite|under|via|together|agreed|deal|temporarily|specifically|throughout|assumed|supposedly)\b/i.test(
    s,
  )
export function corporateEdge(raw: string): Link | undefined {
  if (raw.length > 240) return
  const text = legal(raw)
  const root = text.match(/^(.+?) (?:has no parent company|is the ultimate parent company)$/i)
  if (root && name(root[1])) return { from: legal(root[1]), to: '', kind: 'root' }
  const match = text.match(
    /^(.+?) (is a trading name of|is an alias of|trades as|is also known as|is a wholly[- ]owned subsidiary of|is a subsidiary of|is wholly owned by|is not a subsidiary of|is not wholly owned by|is not the parent company of|does not own 100% of|is the parent company of|owns 100% of) (.+)$/i,
  )
  if (!match) return
  const a = legal(match[1]),
    b = legal(match[3]),
    verb = match[2].toLowerCase()
  if (!name(a) || !name(b) || /[.]\s+[\p{L}].*(?:company|owned|has|is)\b/iu.test(a + ' ' + b)) return
  const inverse = /^(?:trades|is also|owns|does not own)|the parent company of/.test(verb)
  const kind = /trading|alias|trades|known/.test(verb) ? 'name' : /not/.test(verb) ? 'not' : 'parent'
  return { from: inverse ? b : a, to: inverse ? a : b, kind }
}
export type Target = { entity: string; direct: boolean; metric?: string; year?: number }
export function ownerRequest(text: string): Target | undefined {
  const q = text
    .trim()
    .replace(/[?!.]$/, '')
    .trim()
  const money = q.match(
    /^(?:what (?:is|was)|find|show) (?:the )?(?:fy\s*)?((?:19|20)\d\d) (revenue|net income|operating income) (?:of|for) (?:the )?ultimate parent (?:company )?of (.+)$/i,
  )
  if (money) return { entity: legal(money[3]), direct: false, metric: money[2], year: +money[1] }
  const subject = q.match(
    /^(?:who ultimately owns|trace (?:the )?ownership of|who is (?:the )?ultimate parent (?:company )?of|which company ultimately owns) (.+)$/i,
  )
  if (subject) return { entity: legal(subject[1]), direct: false }
  const single = q.match(/^who is (?:the )?(?:immediate|direct) parent (?:company )?of (.+)$/i)
  if (single) return { entity: legal(single[1]), direct: true }
}
type Fact = Link & { id: string; ref: Ref }
function claims(e: Evaluation) {
  const by = new Map<string, Fact[]>(),
    reverse = new Map<string, Fact[]>()
  for (const d of e.available)
    d.entries.forEach((x, i) => {
      if (!x.prose) return
      const edge = corporateEdge(x.quote)
      if (!edge) return
      const key = normalize(edge.from),
        facts = by.get(key) || []
      facts.push({ ...edge, ref: { doc: d.id, index: i }, id: entryKey(d, i) })
      by.set(key, facts)
      if (edge.kind === 'name') {
        const alias = normalize(edge.to),
          names = reverse.get(alias) || []
        names.push(facts[facts.length - 1])
        reverse.set(alias, names)
      }
    })
  return { by, reverse }
}
// An explicit denial can have been filed under a different trading name.
// Walk backwards solely to find counterevidence, never to infer new owners.
function opposition(index: ReturnType<typeof claims>, start: string, choice: Fact) {
  const reached = new Set([start]),
    used: Fact[] = [],
    bad: Fact[] = []
  for (const name of reached) {
    if (reached.size > 128) return { excess: true, bad: [] }
    for (const f of index.reverse.get(name) || []) {
      const alias = normalize(f.from)
      used.push(f)
      reached.add(alias)
      for (const c of index.by.get(alias) || []) {
        if (c.kind === 'name' && normalize(c.to) !== name) bad.push(c)
        if (c.kind === 'root' && choice.kind !== 'root') bad.push(c)
        if (c.kind === 'parent' && normalize(c.to) !== normalize(choice.to)) bad.push(c)
        if (c.kind === 'not' && normalize(c.to) === normalize(choice.to)) bad.push(c)
      }
    }
  }
  return { excess: false, bad: bad.length ? [...used, ...bad] : [] }
}
export function ownership(e: Evaluation, target: Target, stage: Stage): Draft {
  const edges = stage(
    'Relationship index',
    () => claims(e),
    (m) => m.by.size + ' subjects with explicit corporate disclosures.',
  )
  const report: Statement[] = []
  const selected: string[] = []
  const seen = new Map<string, number>()
  let cursor = target.entity
  let parents = 0
  function disputed(why: string, facts: Fact[] = []): Draft {
    const used = unique([...selected, ...facts.map((v) => v.id)])
    return {
      status: 'Conflict',
      answer: why,
      selected: used,
      report: [
        ...report,
        line(
          'conflict',
          'Disclosures disagree',
          why,
          facts.length ? facts.map((v) => v.ref) : report.flatMap((s) => s.refs),
        ),
      ],
    }
  }
  for (let step = 0; step < 16; step++) {
    const key = normalize(cursor)
    if (seen.has(key)) return disputed('The ownership evidence forms a cycle. No owner can be certified.')
    seen.set(key, step)
    const options = stage(
      'Registry lookup',
      () => edges.by.get(key) || [],
      (rows) => cursor + ' · ' + rows.length + ' disclosure(s) in scope.',
    )
    const positive = options.filter((f) => f.kind !== 'not')
    const kinds = unique(positive.map((f) => f.kind + '#' + normalize(f.to)))
    if (kinds.length > 1)
      return disputed('Different identities or parents are reported for ' + cursor + '.', positive)
    if (!positive.length)
      return unavailable(
        'Missing evidence for ' +
          cursor +
          '. The last visible company is not necessarily the ultimate parent.',
      )
    const choice = positive[0]
    if (choice.kind !== 'name') {
      const oppositionCheck = stage(
        'Alias cross-check',
        () => opposition(edges, key, choice),
        (v) =>
          v.excess
            ? 'Alias budget exceeded.'
            : v.bad.length
              ? 'Related statements disagree.'
              : 'No opposing disclosure under a linked name.',
      )
      if (oppositionCheck.excess) return unavailable('Too many names to check safely. Narrow the scope.')
      if (oppositionCheck.bad.length)
        return disputed('Linked disclosures disagree for ' + cursor + '.', [
          ...positive,
          ...oppositionCheck.bad,
        ])
    }
    if (choice.kind === 'parent') {
      const denial = options.filter((f) => f.kind === 'not' && normalize(f.to) === normalize(choice.to))
      if (denial.length)
        return disputed('The parent relationship is disputed for ' + cursor + '.', [...positive, ...denial])
      parents++
    }
    const title = { name: 'Trading name', parent: 'Parent company', root: 'Group boundary', not: 'Denied' }[
      choice.kind
    ]
    selected.push(...positive.map((f) => f.id))
    report.push(
      line(
        'fact',
        title,
        choice.kind === 'root'
          ? choice.from + ' has no higher reported parent.'
          : choice.from + ' → ' + choice.to,
        positive.map((f) => f.ref),
      ),
    )
    if (choice.kind === 'name') {
      cursor = choice.to
      continue
    }
    if (choice.kind === 'parent') {
      if (seen.has(normalize(choice.to)))
        return disputed('The ownership evidence forms a cycle. No owner can be certified.')
      cursor = choice.to
      if (!target.direct) continue
    } else cursor = choice.from
    if (!parents)
      return unavailable(
        'This filing describes the subject itself as a group boundary. It supplies no parent.',
      )
    const role = target.direct ? 'direct' : 'ultimate'
    if (!target.metric)
      return {
        status: 'Derived',
        answer: cursor + ' is the ' + role + ' parent of ' + target.entity + '.',
        selected,
        report,
      }
    const fields = stage(
      'Statement lookup',
      () =>
        catalog(e).filter(
          (f) =>
            normalize(f.entity) === normalize(cursor) &&
            f.year === target.year &&
            !f.quarter &&
            normalize(f.metric) === normalize(target.metric!),
        ),
      (xs) =>
        cursor +
        ' · ' +
        target.metric +
        ' · FY' +
        target.year +
        ' · ' +
        xs.length +
        ' matching annual fields.',
    )
    const f = fields[0]?.finding
    if (!f)
      return unavailable('No verified ' + target.metric + ' for ' + cursor + ' in FY' + target.year + '.')
    if (f.status === 'Conflict' || fields.length > 1)
      return {
        status: 'Conflict',
        answer: 'The parent is traceable, but the annual figures are not unique.',
        selected: [...selected, ...fields.map((x) => x.finding.id)],
        report: [
          ...report,
          line(
            'conflict',
            'Annual figures',
            'Reconcile the filings before using this measure.',
            fields.flatMap((x) => x.finding.refs),
          ),
        ],
      }
    if (
      f.hypothetical ||
      typeof f.value !== 'number' ||
      !/^(USD|CAD|EUR|GBP)$/.test(f.unit) ||
      f.rounded?.length
    )
      return unavailable('An exact reported amount and currency are required.')
    const amount = f.unit + ' ' + f.value.toLocaleString('en-US', { maximumFractionDigits: 12 })
    const label = fields[0].metric + ' · FY' + target.year
    return {
      status: 'Derived',
      answer: cursor + ' · ' + label + ': ' + amount,
      selected: [...selected, f.id],
      report: [...report, line('fact', label, amount, f.refs)],
    }
  }
  return unavailable('The ownership chain exceeds the 16-step verification budget.')
}
