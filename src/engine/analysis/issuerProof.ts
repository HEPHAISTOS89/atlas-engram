import {
  entryKey,
  normalize,
  unique,
  type Evaluation,
  type Source,
  type Ref,
  type Statement,
} from '../model.ts'
import { line, type Draft } from './results.ts'

// A lexical lead is *not* an answer. Independently compile only predicates
// we can discharge. Anything left over (e.g. EPS, a threshold, a date,
// a different time base, a negation) prevents promotion. Qualitative
// adjectives are disclosed as such; report the numbers, never a peer rank.
function request(text: string) {
  const match = normalize(text).match(
    /^which (big (?:6|six) (?:canadian )?bank|bank|issuer|company|firm) (.+?)\??$/,
  )
  if (!match) return
  const peer = match[1].startsWith('big'),
    bank = match[1].endsWith('bank')
  const body = match[2].replace(/\?$/, '')
  const clauses = body
    .split(/\s*(?:[,;]\s*|\b(?:and|yet|but|while|whereas|although)\b\s*)+/)
    .filter(Boolean)
  let asset = '',
    capital = 0,
    income = 0,
    gain = false
  const qualitative = /\b(?:landmark|massive|surging|surged|large|substantial)\b/.test(body)
  for (const part of clauses) {
    const t = part
      .replace(/^(?:saw|reported|experienced|recorded) /, '')
      .replace(/ despite (?:the |a )?(?:capital |one-off )?(?:windfall|gain)$/, '')
    const deal = t.match(
      /^(?:(?:executed |completed )?(?:a |the )?(?:landmark )?([\p{L}.-]+) divestiture|(?:sold|divested) ([\p{L}.-]+) shares|(?:completed )?(?:a |the )?sale of ([\p{L}.-]+) shares)( (?:generating|for|with) (?:an? )?(?:(?:massive|large|substantial) )?after[- ]tax gain)?$/u,
    )
    if (deal && !asset) {
      asset = deal[1] || deal[2] || deal[3]
      gain = !!deal[4]
      continue
    }
    const signal = t.match(
      /^(?:(surging|rising|higher|declining|lower|falling) (cet1|adjusted net income|adjusted earnings)|(cet1|adjusted net income|adjusted earnings) (surged|increased|rose|grew|rising|declined|declining|fell|falling|down|up))( (?:year[- ]over[- ]year|yoy))?$/,
    )
    if (!signal) return
    const direction = /^(?:declin|lower|fall|fell|down)/.test(signal[1] || signal[4]) ? -1 : 1
    if ((signal[2] || signal[3]) === 'cet1') {
      if (capital || signal[5]) return
      capital = direction
    } else {
      if (income || !signal[5]) return
      income = direction
    }
  }
  if (!asset || !income || !/^\p{L}[\p{L}.-]{1,40}$/u.test(asset)) return
  return { asset, capital, income, peer, bank, gain, qualitative }
}
type Query = NonNullable<ReturnType<typeof request>>
type Evidence = { d: Source; i: number; q: string }
const ref = (r: Evidence): Ref => ({ doc: r.d.id, index: r.i })
function row(e: Evaluation, d: Source, i: number): Evidence | undefined {
  const entry = d.entries[i]
  if (!entry?.quote) return
  const n = e.nodes.get(entryKey(d, i))
  if (n?.status !== 'Reported' || n.hypothetical || !n.refs.some((r) => r.doc === d.id && r.index === i))
    return
  return { d, i, q: entry.quote }
}
const caution =
  /\b(?:not|no|neither|never|denied|denies|cancelled|canceled|withdrawn|retracted|incorrect|reversed|restated|expects?|expected|forecast|would|plans?|planned|may|could|will|proposed|anticipated|outlook)\b|n['’]t\b/i
function peerProof(e: Evaluation, legal: string, when: string) {
  // The regulator record is scoped like every other source. Never infer
  // membership from the issuer name or the filename.
  for (const d of e.available) {
    if (d.known > when || d.valid > when || !d.url || !/^https:\/\/www\.osfi-bsif\.gc\.ca\//i.test(d.url))
      continue
    for (let i = 0; i < d.entries.length; i++) {
      const first = row(e, d, i)
      if (!first || !/designated as D-SIBs:/i.test(first.q)) continue
      const evidence = [first]
      for (let j = i + 1; j <= i + 3 && !evidence.at(-1)!.q.endsWith('.'); j++) {
        const next = row(e, d, j)
        if (!next) break
        evidence.push(next)
      }
      const statement = normalize(evidence.map((x) => x.q).join(' '))
      if (!statement.endsWith('.') || caution.test(statement)) continue
      const members = statement
        .slice(0, -1)
        .split('designated as d-sibs:')
        .at(-1)!
        .split(/,\s*(?:and\s+)?/)
        .map((s) => s.trim())
      if (members.length === 6 && unique(members).length === 6 && members.includes(legal)) {
        const peer = d.entries.findIndex(
          (x) => /Canada['’]s six largest banks/i.test(x.quote) && !caution.test(x.quote),
        )
        const basis = row(e, d, peer)
        if (basis) return [...evidence, basis]
      }
    }
  }
}
const amount = (x: string) =>
  /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(x) ? Number(x.replaceAll(',', '')) : NaN
function prove(e: Evaluation, d: Source, name: string, plan: Query): Draft | undefined {
  const source = (i: number) =>
    normalize(d.entries[i]?.entity || '') === normalize(name) ? row(e, d, i) : undefined
  const rows = d.entries.map((_, i) => source(i)).filter((x): x is Evidence => !!x)
  const report: Statement[] = []
  const claim = (label: string, value: string, ...support: Evidence[]) =>
    report.push(line('inference', label, value, support.map(ref)))
  const sales = rows.filter(
    (x) => normalize(x.q).match(/^(?:[a-z]\) )?sale of (.+?) shares$/)?.[1] === plan.asset,
  )
  if (sales.length !== 1) return
  const section = sales[0]
  const action = source(section.i + 1)
  if (
    !action ||
    caution.test(action.q.replace(/^On May \d{1,2}, /i, '')) ||
    !/\b(?:bank|company|we) sold /i.test(action.q) ||
    !normalize(action.q)
      .split(/[^a-z.-]/)
      .includes(plan.asset)
  )
    return
  const deal = action.q.match(
    /\b(?:bank|company|we) sold (?:its )?(?:entire )?(?:remaining )?(?:equity )?(?:investment in |stake in |shares of )(?:the )?(.{1,86}?)(?:[ (]*[“"]| through |[.]$)/i,
  )
  if (!deal || !normalize(deal[1]).split(' ').includes(plan.asset)) return
  claim('Disposal', deal[1].trim() + ' · sold', section, action)
  const basis = rows
    .slice(0, 30)
    .find((x) => /amounts are expressed in Canadian dollars/i.test(x.q) && !caution.test(x.q))
  const money = basis ? 'CA$' : '$'
  if (plan.gain) {
    const gains = rows.flatMap((x) => {
      const m = x.q.match(
        /^[•·–-]?\s*Gain on sale of (.+?) shares of \$[\d,.]+ (?:million|billion) \(\$([\d,.]+) (million|billion) after tax\b/i,
      )
      return m &&
        normalize(m[1]) === plan.asset &&
        !caution.test(x.q) &&
        Number.isFinite(amount(m[2])) &&
        amount(m[2]) > 0
        ? [{ x, value: money + m[2] + ' ' + m[3] }]
        : []
    })
    if (gains.length !== 1) return
    claim('After-tax gain', gains[0].value, gains[0].x, ...(basis ? [basis] : []))
  }
  if (plan.capital) {
    let impact: Evidence | undefined,
      points = 0
    for (let i = section.i + 2; i <= section.i + 12; i++) {
      const x = source(i)
      if (
        !x ||
        (/^[a-z]\) |^.{1,16}transaction [A-Z]|^Sale of |^Acquisition of /i.test(x.q) &&
          !/^The transaction (?:increased|decreased)/i.test(x.q))
      )
        break
      const m = x.q.match(
        /^The (?:transaction|sale) (increased|decreased) (?:Common Equity Tier 1 \(CET1\)|CET1) (?:capital |ratio )?by (?:approximately )?([\d.]+) (?:basis points|bps)\b/i,
      )
      if (!m) continue
      if (impact || caution.test(x.q.split('.')[0])) return
      impact = x
      points = Number(m[2]) * (normalize(m[1]) === 'increased' ? 1 : -1)
    }
    if (!impact || !Number.isFinite(points) || Math.sign(points) !== plan.capital) return
    claim(
      'Transaction impact · CET1',
      (points > 0 ? '+' : '') + points + ' bp · approximate, not the change over the quarter',
      section,
      action,
      impact,
    )
  }
  const periods = rows.filter((x) =>
    /^(?:first|second|third|fourth) quarter financial highlights,? compared with the .+? quarter last year:$/i.test(
      x.q,
    ),
  )
  if (periods.length !== 1) return
  const period = periods[0],
    quarter = period.q.split(' ')[0].toLowerCase()
  if (!normalize(period.q).includes('with the ' + quarter + ' quarter last year')) return
  const values = []
  for (let i = period.i + 1; i <= period.i + 10; i++) {
    const x = source(i)
    if (!x || /highlights|year.to.date|^.{0,12}months ended/i.test(x.q)) break
    const m = x.q.match(
      /^[•·–-]?\s*Adjusted net income was \$([\d,.]+) (million|billion), compared with \$([\d,.]+) (million|billion)\.$/i,
    )
    if (m && m[2] === m[4]) values.push({ x, current: m[1], previous: m[3], unit: m[2] })
  }
  if (values.length !== 1) return
  const { x, current, previous, unit } = values[0]
  if (
    !Number.isFinite(amount(current)) ||
    !Number.isFinite(amount(previous)) ||
    Math.sign(amount(current) - amount(previous)) !== plan.income
  )
    return
  claim(
    'Adjusted net income · ' + quarter + ' quarter vs. last year',
    money +
      current +
      ' ' +
      unit +
      ' vs. ' +
      money +
      previous +
      ' ' +
      unit +
      ' · ' +
      (plan.income > 0 ? 'higher' : 'lower'),
    period,
    x,
    ...(basis ? [basis] : []),
  )
  if (plan.bank && !/\bbank\b/i.test(name)) return
  if (plan.peer) {
    const alias = rows.find((x) => {
      const m = x.q.match(
        /^(?:The )?(.{2,85}? Bank) and its subsidiaries are collectively known as (.+?) (?:\(|[“"])/i,
      )
      return m && normalize(m[2]) === normalize(name)
    })
    if (!alias) return
    const legal = alias.q.split(/ and its subsidiaries/i)[0].replace(/^The /i, '')
    const ledger = peerProof(e, normalize(legal), d.known)
    if (!ledger) return
    claim(
      'Peer group · six Canadian D-SIBs',
      legal + ' · listed in the supplied register',
      alias,
      ...ledger,
    )
  }
  const heading = rows
    .slice(0, 10)
    .find(
      (y) =>
        normalize(y.q).includes(normalize(name) + ' reports ' + quarter + ' quarter ') &&
        /\d{4} results$/i.test(y.q),
    )
  const year = heading?.q.match(/(\d{4}) results$/i)?.[1]
  if (year && heading)
    report.find((s) => s.title.startsWith('Adjusted net income'))!.refs.push(ref(heading))
  const selected = unique(report.flatMap((s) => s.refs.map((r) => entryKey(e.byId.get(r.doc)!, r.index))))
  return {
    status: 'Derived',
    answer:
      name +
      ' · ' +
      quarter +
      ' quarter' +
      (year ? ' ' + year : '') +
      '. Adjusted net income ' +
      (plan.income > 0 ? 'rose' : 'fell') +
      ' year over year.' +
      (plan.qualitative ? ' Magnitude is descriptive; see the figures.' : ''),
    report,
    selected,
  }
}

export function issuerProof(e: Evaluation, q: string, issuer: string, source: string) {
  const plan = request(q),
    d = e.byId.get(source)
  if (!plan || !d || e.state.get(source) !== 'Available') return
  // Defensive abstention on a possible correction, even in a separate release.
  for (const doc of e.available) {
    if (
      doc.entries.some(
        (x) =>
          normalize(x.entity || '') === normalize(issuer) &&
          /\b(?:correction|retract(?:ed|ion)|incorrect|denied|restatement|erroneous)\b/i.test(x.quote) &&
          (normalize(x.quote).includes(plan.asset) || /\b(?:adjusted net income|CET1)\b/i.test(x.quote)),
      )
    )
      return
  }
  return prove(e, d, issuer, plan)
}
