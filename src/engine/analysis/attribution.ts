import { entryKey, unique, type Evaluation, type Hit, type Ref, type Statement } from '../model.ts'
import { entityAliases, includes, phrase, variants, type Field } from './catalog.ts'
import { line, type Draft, type Stage } from './results.ts'
import type { Query } from './request.ts'

const causal =
  /\b(attribut(?:e|ed|able)|due to|because|as a result|(?:primarily|mainly|largely) (?:from|reflects?|to|related|for)|driven by|result(?:s|ing|ed) from|reflect(?:ed|s|ing)|caused by|(?:to|in order to) (?:expand|fund|support|build|accelerate|develop|invest|improve)|explained by|related to|from higher|from lower)\b/i
const attributed =
  /\b(ceo|cto|coo|cfo|chief (?:executive|financial|technology|operating) officer|management (?:said|stated|attributed|explained)|executives? (?:said|stated|attributed|explained)|president)\b/i
const officers = {
  ceo: /\b(ceo|chief executive officer)\b/i,
  cfo: /\b(cfo|chief financial officer)\b/i,
}
const speculative =
  /\b(forecast|guidance|expect(?:s|ed)?|might|could|hypothetical|projected|would|will|plan(?:s|ning)? to|not|didn't|cannot|never|no|denied|denies|disputed)\b/i

type Quote = {
  ref: Ref
  id: string
  body: string
  executive: boolean
  score: number
  period: string
  partial: boolean
}
function search(
  e: Evaluation,
  q: Query,
  entity: string,
  hits: Map<string, number>,
  entities: string[],
  linked: Set<string>,
  otherMetrics: string[],
) {
  const aliases = entityAliases(entity),
    metricNames = variants(q.metrics[0])
  const candidates: Quote[] = []
  for (const doc of e.available) {
    const heading = phrase(doc.title)
    const exact = aliases.some((alias) => includes(heading, alias))
    const other = entities.some(
      (s) => s !== entity && entityAliases(s).some((alias) => includes(heading, alias)),
    )
    if (other && !exact) continue
    for (let index = 0; index < doc.entries.length; index++) {
      const entry = doc.entries[index]
      const content = entry.quote
      if (!causal.test(content) || speculative.test(content)) continue
      const clauses = content.split(/(?<=[.!?;])\s+|\b(?:while|whereas|but|although|however)\b/i)
      if (
        !clauses.some((s) => {
          const at = s.search(causal)
          if (at <= 0) return false
          const subject = phrase(s.slice(0, at))
          // "Revenue rose because of R&D" is not an explanation of R&D.
          return (
            metricNames.some((term) => includes(subject, term)) &&
            !otherMetrics.some((term) => includes(subject, term))
          )
        })
      )
        continue
      const normalized = phrase(content)
      // Explicit issuer metadata takes precedence over a mere co-occurrence.
      if (entry.entity && !aliases.some((a) => entityAliases(entry.entity!).includes(a))) continue
      if (entity && !entry.entity && (!exact || other) && !aliases.some((a) => includes(normalized, a)))
        continue
      if (entities.some((s) => s !== entity && entityAliases(s).some((a) => includes(normalized, a))))
        continue
      if (q.speaker) {
        const role = doc.title + ' ' + content
        if (!officers[q.speaker].test(role) || officers[q.speaker === 'ceo' ? 'cfo' : 'ceo'].test(role))
          continue
      }
      const yearPattern = /\b(?:19|20|21)\d{2}\b/g
      const dates = phrase(entry.period || content).match(yearPattern) || heading.match(yearPattern) || []
      const year = dates.length ? Math.max(...dates.map(Number)) : undefined
      const quarter = phrase([entry.period, doc.title, content].join(' ')).match(/\bq([1-4])\b/)?.[1]
      if (q.quarter && q.quarter !== Number(quarter)) continue
      if (q.last) {
        if (year ? year > q.last || year <= (q.first || q.last - 1) : !linked.has(doc.id)) continue
      }
      const executive = attributed.test(doc.title + ' ' + content)
      const period = [quarter ? 'Q' + quarter : '', year ? 'FY' + year : ''].filter(Boolean).join(' ')
      const partial = !!((quarter && !q.quarter) || (q.first && q.last && q.last - q.first > 1))
      const id = entryKey(doc, index)
      // Keep the literal quote; this agent locates management's account, it
      // does not infer a causal mechanism or extrapolate to an entire window.
      const score =
        (hits.get(id) || 0) + (executive ? 2 : 0) + (linked.has(doc.id) ? 1 : 0) + (year === q.last ? 1 : 0)
      candidates.push({ ref: { doc: doc.id, index }, id, body: content, executive, score, period, partial })
    }
  }
  return candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))[0]
}

// A reported trend is a claim, not an override of the ledger. Only challenge
// a directional statement if it names the metric, basis and **same** interval.
// A quarterly quote cannot refute five years of audited annual amounts.
function opposingAccount(entity: string, x: Quote, q: Query, measured: Statement[]) {
  if (
    !x.executive ||
    !q.last ||
    !q.first ||
    x.period !== (q.quarter ? 'Q' + q.quarter + ' ' : '') + 'FY' + q.last
  )
    return
  const body = x.body
    .split(/(?<=[.!?;])\s+|\b(?:while|whereas|but|although|however)\b/i)
    .find(
      (clause) =>
        causal.test(clause) &&
        variants(q.metrics[0]).some((m) => includes(phrase(clause.slice(0, clause.search(causal))), m)),
    )
  if (
    !body ||
    /\b(?:adjusted|non[- ]gaap|excluding|sequential|organic|constant currency|per share|segment|division|margin|would|versus budget|year to date|ytd)\b/i.test(
      body,
    )
  )
    return
  const annual =
    /\b(?:year[- ](?:over|on)[- ]year|yoy|from (?:a year earlier|the (?:prior|previous) year))\b/i.test(
      body,
    )
  const dated = body.match(
    /\bfrom (?:FY|fiscal(?: year)? )?(\d{4}) (?:through|to) (?:FY|fiscal(?: year)? )?(\d{4})\b/i,
  )
  if (!(dated && +dated[1] === q.first && +dated[2] === q.last) && !(annual && q.last - q.first === 1))
    return
  const trend = phrase(body.slice(0, body.search(causal)))
  const up = /\b(?:rose|increased|grew|climbed)\b/.test(trend)
  const down = /\b(?:fell|declined|decreased|dropped)\b/.test(trend)
  if (up === down) return
  const row = measured.find((s) => (entity ? s.title.startsWith(entity + ' · ') : !s.title.includes(' · ')))
  const series = row?.series?.find((s) => s.label === q.metrics[0])
  if (
    !row ||
    !series ||
    series.start <= 0 ||
    series.end === series.start ||
    up === series.end > series.start
  )
    return
  return line(
    'conflict',
    row.title + ' · Direction differs',
    q.metrics[0] +
      ' ' +
      (up ? 'fell' : 'rose') +
      ' in the reported amounts. Management described ' +
      (up ? 'an increase' : 'a decrease') +
      '. Check the reporting basis before attributing a cause.',
    [...row.refs, x.ref],
  )
}
export function explain(
  e: Evaluation,
  fields: Field[],
  q: Query,
  hits: Hit[],
  draft: Draft,
  stage: Stage,
  subjects?: string[],
): Draft {
  const measured = draft.report.filter((x) => x.series?.length)
  if (q.driverOnly && measured.length === 1) {
    // Do not explain an alleged increase that the evidence contradicts.
    const series = measured[0].series!
    const a = series.find((x) => x.label === q.metrics[0])
    const b = series.find((x) => x.label !== q.metrics[0])
    if (
      a &&
      ((q.positive && a.percent <= 0) ||
        (q.negative && a.percent >= 0) ||
        (b && q.comparison && (q.comparison === 'lower' ? a.percent >= b.percent : a.percent <= b.percent)))
    ) {
      const answer = 'The measured change does not support the premise of that question.'
      return {
        ...draft,
        status: 'Unknown',
        answer,
        report: [...draft.report, line('gap', 'Premise not supported', answer)],
      }
    }
  }
  const entities = unique(fields.map((f) => f.entity)).filter(Boolean)
  const records = fields.filter((f) => draft.selected.includes(f.finding.id))
  const targets = subjects ?? unique(records.map((f) => f.entity)).slice(0, 8)
  if (!targets.length) return draft
  const ranks = new Map(hits.map((h) => [h.id, h.score]))
  const otherMetrics = unique(fields.map((f) => f.metric))
    .filter((name) => name !== q.metrics[0])
    .flatMap(variants)
  const sources = stage(
    'Attribution',
    () =>
      targets.map((entity) => {
        const linked = new Set(records.filter((f) => f.entity === entity).flatMap((f) => f.finding.sources))
        return { entity, match: search(e, q, entity, ranks, entities, linked, otherMetrics) }
      }),
    (found) =>
      found.filter((f) => f.match).length +
      ' of ' +
      found.length +
      ' series with period-specific context for ' +
      q.metrics[0] +
      '. No causal inference.',
  )
  const report: Statement[] = [...draft.report],
    selected = [...draft.selected]
  let answered = 0,
    disputes = 0
  for (const { entity, match } of sources) {
    if (match) {
      selected.push(match.id)
      const title = [
        entity,
        match.period,
        q.metrics[0],
        match.executive ? 'Management statement' : 'Source context',
      ]
        .filter(Boolean)
        .join(' · ')
      report.push(line('quote', title, match.body, [match.ref]))
      const dispute = opposingAccount(entity, match, q, measured)
      if (dispute) {
        report.push(dispute)
        disputes++
      } else if (match.executive || !q.executive) answered++
    }
    if (!match || (q.executive && !match.executive)) {
      report.push(
        line(
          'gap',
          entity || 'Explanation',
          'No directly attributable ' +
            (q.speaker ? q.speaker.toUpperCase() + ' ' : q.executive ? 'executive ' : '') +
            'explanation for this period was found.',
        ),
      )
    }
  }
  if (disputes)
    return {
      ...draft,
      selected,
      report,
      status: 'Conflict',
      answer:
        (q.driverOnly ? '' : draft.answer + ' ') +
        'Management commentary conflicts with the direction of the reported amounts. No causal conclusion.',
    }
  const partial = sources.some((s) => s.match?.partial)
  const note = answered
    ? (q.driverOnly ? answered + ' relevant ' + (answered > 1 ? 'passages. ' : 'passage. ') : '') +
      (partial
        ? 'Partial-period context only. The sources do not establish a cause for the full period.'
        : 'Attribution is not proof of causation.')
    : 'No attributable explanation found in eligible evidence.'
  const status =
    q.driverOnly && draft.status !== 'Conflict' ? (answered ? 'Matches' : 'Unknown') : draft.status
  return { ...draft, status, answer: q.driverOnly ? note : draft.answer + ' ' + note, selected, report }
}
