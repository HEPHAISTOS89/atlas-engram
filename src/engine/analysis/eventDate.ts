import { entryKey, normalize, today, validDate } from '../model.ts'
import { entityOf } from '../intake/measure.ts'
import type { Evaluation, Ref, Source } from '../model.ts'
import { line, unavailable, type Draft, type Stage } from './results.ts'

const months =
  'January February March April May June July August September October November December'.split(' ')
const two = (x: number) => String(x).padStart(2, '0')
const key = (s: string) => normalize(s).replaceAll('’', "'")
type Dated = {
  denied?: boolean
  name: string
  date: string
  iso: string
  quote: string
  id: string
  ref: Ref
  support?: { id: string; ref: Ref; quote: string }[]
}

// Keep the source rows of a wrapped legal name and of any buyer alias.
// Neither proximity nor a ticker match alone establishes identity.
function pair(e: Evaluation, d: Source, index: number, entity: string) {
  const current = d.entries[index],
    next = d.entries[index + 1]
  const here = current.locator.match(/^Page (\d+) · Line (\d+)$/),
    there = next?.locator.match(/^Page (\d+) · Line (\d+)$/)
  if (!here || !there || here[1] !== there[1] || Number(here[2]) + 1 !== Number(there[2])) return
  const candidates = [index, index + 1].map((i) => {
    const item = d.entries[i],
      id = entryKey(d, i),
      n = e.nodes.get(id)
    if (
      !item.prose ||
      item.entity !== entity ||
      n?.status !== 'Reported' ||
      n.hypothetical ||
      !n.refs.some((r) => r.doc === d.id && r.index === i)
    )
      return
    return { id, ref: { doc: d.id, index: i }, quote: item.quote }
  })
  if (candidates.every((r) => !!r)) return candidates
}
function namedBuyer(e: Evaluation, d: Source, buyer: string, entity: string, actor: string) {
  if (key(actor) === buyer) return []
  for (let i = 0; i < d.entries.length; i++) {
    const entry = d.entries[i],
      description = key(entry.quote)
    if (entry.entity !== entity || !entry.prose || !description.includes(buyer)) continue
    // Long reports store a few original lines together, with the span
    // recorded in their locator. Require the attribution in this chunk.
    const collective = description.match(
      /(?:^|[—:]\s*)([^,—:]{2,86}), (?:a [^,]{1,60}, )?together with its (?:consolidated )?subsidiaries\b[^;]{0,280}\(collectively [“"]([^"”]{1,64})[”"] or the [“"](?:company|corporation|group)[”"]\)/,
    )
    if (collective && collective[1] === buyer && collective[2] === key(actor)) {
      const id = entryKey(d, i),
        n = e.nodes.get(id)
      if (
        n?.status === 'Reported' &&
        !n.hypothetical &&
        n.refs.some((r) => r.doc === d.id && r.index === i)
      )
        return [{ id, ref: { doc: d.id, index: i }, quote: entry.quote }]
    }
    if (!description.startsWith(buyer + ' (')) continue
    const proof = pair(e, d, i, entity)
    if (!proof) continue
    const clause = key(proof.map((x) => x.quote).join(' ')).slice(buyer.length)
    const names = clause.match(
      /^ \(together with its subsidiaries, the [“"](?:corporation|company|group)[”"] or [“"]([^"”]+)[”"]\) is\b/,
    )
    if (names && names[1] === key(actor)) return proof
  }
}
// Narrow event grammar. An announcement, expected closing, consolidation
// window, period-end or filing date is not a transaction completion date.
function event(e: Evaluation, buyer: string, target: string) {
  const out: Dated[] = []
  const normalizedBuyer = key(entityOf(buyer) || buyer)
  for (const d of e.available) {
    const names = new Map<string, ReturnType<typeof namedBuyer>>()
    for (const [index, entry] of d.entries.entries()) {
      if (!entry.entity || key(entry.entity) !== normalizedBuyer || entry.quote.length > 1000) continue
      const text = entry.quote.trim().replace(/^[•·–-]\s*/, '')
      const id = entryKey(d, index),
        n = e.nodes.get(id)
      if (
        n?.status !== 'Reported' ||
        n.hypothetical ||
        !n.refs.some((r) => r.doc === d.id && r.index === index)
      )
        continue
      const ref = { doc: d.id, index }
      const common = { name: entry.entity, id, quote: entry.quote, ref }
      // Collect contrary evidence independently, including a second document.
      // Do not use an assertion about a different target as a rebuttal.
      const tail = key(text)
        .split('acquisition of ' + target)
        .slice(1)
      if (
        tail.some((t) => !t || /^[\s,.;:]/.test(t)) &&
        /\b(?:not (?:yet )?(?:been )?(?:complete[d]?|close[d]?|finali[sz]ed)|didn['’]t (?:complete|close)|never (?:closed|completed)|retracted|withdrawn|rescinded|terminated|cancell?ed|incorrect(?:ly)?|inaccurate|denied)\b/i.test(
          text,
        )
      ) {
        out.push({ ...common, denied: true, iso: '', date: '' })
        continue
      }
      // An announcement only qualifies if the sentence asserts actual
      // completion. Do not let a later explanatory sentence supply a date.
      const prefix = text.match(
        /^On (([A-Za-z]+) (\d\d?), (\d{4})), (.{1,86}?) (?:acquired|(?:completed|closed) (?:its |the )?(?:previously announced )?acquisition(?: \(["“](?:the )?acquisition["”]\))? of) ([^\n]+)(?=\n|$)/i,
      )
      if (prefix) {
        const [, date, month, day, year, actor, object] = prefix
        const iso = year + '-' + two(months.findIndex((w) => key(w) === key(month)) + 1) + '-' + two(+day)
        if (!validDate(iso) || iso > d.known || iso > today() || iso > (e.scope.valid || today())) continue
        if (!names.has(actor))
          names.set(actor, names.size < 32 ? namedBuyer(e, d, buyer, entry.entity, actor) : undefined)
        const alias = names.get(actor)
        if (!alias) continue
        const continuation = object.endsWith(',') && pair(e, d, index, entry.entity)?.[1]
        const value = key(object + (continuation ? ' ' + continuation.quote : ''))
        if (!value.startsWith(target)) continue
        const suffix = value.slice(target.length)
        if (!/^(?:[.]?| \(["“][^"”]{1,90}["”]\)(?:[.]|, pursuant to an?|, for .+)?$)$/.test(suffix))
          continue
        out.push({
          ...common,
          quote: prefix[0],
          iso,
          date,
          support: [...(continuation ? [continuation] : []), ...alias],
        })
        continue
      }
      const m = text.match(
        /^(.{1,260}?)\s+on\s+(([A-Za-z]+)\s+(\d\d?),\s+(\d{4}))(?:(?:[.;])?$|,\s+creating\b)/i,
      )
      if (!m) continue
      const clause = key(m[1])
      const closing = ['completed', 'closed'].some((v) =>
        [
          'acquisition of ' + target + ' ' + v,
          'the acquisition of ' + target + ' was ' + v,
          buyer + ' ' + v + ' the acquisition of ' + target,
          buyer + ' ' + v + ' its acquisition of ' + target,
          'we ' + v + ' the acquisition of ' + target,
        ].includes(clause),
      )
      const month = months.findIndex((word) => key(word) === key(m[3])) + 1
      const iso = m[5] + '-' + two(month) + '-' + two(Number(m[4]))
      if (!closing || !validDate(iso) || iso > d.known || iso > today() || iso > (e.scope.valid || today()))
        continue
      out.push({ ...common, date: m[2], iso })
    }
  }
  return out
}

export function eventDate(e: Evaluation, q: string, stage: Stage): Draft | undefined {
  const match = q
    .trim()
    .match(/^when did (.{1,86}?) (?:complete|close) (?:its |the )?acquisition of ([^?]{1,86})\??$/i)
  if (!match) return
  const dates = stage(
    'Event dates',
    () => event(e, key(match[1]), key(match[2])),
    (v) =>
      v.length + ' closing statements or rebuttals in scope. Announcements and forecast dates excluded.',
  )
  if (!dates.some((d) => !d.denied))
    return unavailable('No explicit completion date is supported for both parties.')
  const conflict = new Set(dates.map((x) => x.iso)).size > 1
  return {
    status: conflict ? 'Conflict' : 'Reported',
    answer: conflict
      ? dates.some((d) => d.denied)
        ? 'The acquisition closing is disputed. Check the correction.'
        : 'Closing dates disagree across the available reports.'
      : dates[0].date,
    selected: dates.flatMap((x) => [x.id, ...(x.support || []).map((s) => s.id)]),
    report: dates.map((x) =>
      line(
        conflict ? 'conflict' : 'quote',
        x.name + (x.denied ? ' · Closing disputed' : ' · Acquisition closed'),
        [
          x.quote,
          ...(x.support || []).filter((r) => r.ref.index === x.ref.index + 1).map((r) => r.quote),
        ].join(' '),
        [x.ref, ...(x.support || []).map((s) => s.ref)],
      ),
    ),
  }
}
