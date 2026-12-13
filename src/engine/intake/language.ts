import type { Entry } from '../model.ts'
import type { Context } from './measure.ts'
import { entityOf, isLevel, metricLabel, metricOf, observation, periodOf, quantity } from './measure.ts'

// An assertion is emitted only for a complete predication. Conditional,
// attributed, modal, and temporal comparisons are not yes/no assertions.
const positive = new Map([
  ['active', 'Active'],
  ['ongoing', 'Active'],
  ['underway', 'Active'],
  ['operational', 'Active'],
  ['under way', 'Active'],
  ['in progress', 'Active'],
  ['running', 'Active'],
  ['approved', 'Approved'],
  ['authorized', 'Approved'],
  ['authorised', 'Approved'],
  ['accepted', 'Approved'],
])
const negative = new Map([
  ['ended', 'Active'],
  ['halted', 'Active'],
  ['abandoned', 'Active'],
  ['discontinued', 'Active'],
  ['terminated', 'Active'],
  ['cancelled', 'Active'],
  ['canceled', 'Active'],
  ['stopped', 'Active'],
  ['inactive', 'Active'],
  ['shut down', 'Active'],
  ['denied', 'Approved'],
  ['rejected', 'Approved'],
  ['declined', 'Approved'],
])
const speculative =
  /\b(?:if|unless|whether|maybe|reportedly|allegedly|may|might|could|would|should|will|shall|expected|expects?|anticipat(?:e|es|ed)|forecast(?:s|ed)?|projected|guidance|likely|predicts?|goals?|targets?|aim(?:s|ed|ing)?|plan(?:ned|s)?|estimate[sd]?|estimated|assum(?:e|es|ing)|believes?|intends?|about|roughly|approximately|potentially)\b/i
const yearPattern =
  /\b(?:q[1-4]\s*)?(?:(?:fy|fiscal(?: year)?|year)\s*)?(?:19|20|21)\d{2}(?:\s*q[1-4])?\b/gi

function polarity(text: string, quote: string, locator: string, ctx: Context): Entry | undefined {
  if (text.length > 152 || text.includes('?') || speculative.test(text)) return
  let clause = text.replace(/[.!]$/, '').replace(/^the\s+/i, '')
  const time = clause.match(/\s+(?:as of|in|during)\s+((?:FY\s*)?(?:19|20|21)\d{2})$/i)
  if (time) clause = clause.slice(0, time.index)
  const declarative = clause.match(
    /^(?:the\s+)?(?:board|committee|management|company|agency)\s+(?:has\s+)?(approved|authorized|authorised|accepted|rejected|denied|discontinued|cancelled|canceled|abandoned|terminated)\s+(?:the\s+)?([\p{Lu}][\p{L}\p{N} _-]{1,60})$/iu,
  )
  if (declarative) clause = declarative[2] + ' was ' + declarative[1]
  clause = clause
    .replace(/\s+(?:continues|continues operating)$/i, ' is active')
    .replace(/\s+(?:has|have|had) not been\s+/i, ' is not ')
  const subject = clause.match(
    /^([\p{L}\p{N}][\p{L}\p{N} &./_'-]{0,78}?)\s*(?::|=|\s+(?:is|was|are|were|remains?|has been|had been|have been|continues? to be))\s+(?:still |currently )?(?:(not|no longer) )?([a-z]+(?: [a-z]+)?)$/iu,
  )
  if (!subject) return
  const entity = subject[1].trim(),
    status = subject[3].toLowerCase()
  if (
    !entity ||
    /^(?:they|it|we|he|she|this|that|who|what|how|why|there|you|i|our)\b/i.test(entity) ||
    /\b(?:is|are|was|were|not|and|or|said|says|stated|believe)\b/i.test(entity)
  )
    return
  const metric = positive.get(status) || negative.get(status)
  // Not cancelled is not evidence of activity: it may still be suspended.
  if (!metric || (subject[2] && negative.has(status))) return
  const period = time ? periodOf(time[1]) : ctx.period
  return {
    label: metricLabel(metric, { entity, period }),
    entity,
    metric,
    period,
    assertion: 'polarity',
    value: !subject[2] && positive.has(status) ? 'Yes' : 'No',
    quote,
    locator,
  }
}

// Only company names immediately adjacent to the metric or to a reporting
// verb are used, never names mentioned elsewhere in an unrelated sentence.
function issuer(prefix: string) {
  const text = prefix
    .trim()
    .replace(
      /^(?:in|for|during|as of)\s+(?:the )?(?:q[1-4]\s*)?(?:fy\s*|fiscal(?: year)?\s*)?(?:19|20|21)\d{2}[:,]?\s*/i,
      '',
    )
    .replace(/^(?:q[1-4]\s*)?(?:fy\s*|fiscal(?: year)?\s*)?(?:19|20|21)\d{2}[:,]?\s*/i, '')
    .replace(
      /\s+(?:reported|reports|posted|posts|recorded|earned|had|generated|disclosed|announced|spent|invested)(?:\s+(?:a|its|total|annual))?$/i,
      '',
    )
    .replace(/\s+(?:q[1-4]\s*)?(?:fy\s*|fiscal(?: year)?\s*)?(?:19|20|21)\d{2}$/i, '')
    .replace(/[’']s$/, '')
    .replace(/[\s·:—-]+$/, '')
  if (
    !text ||
    /^(?:i|we|he|she|the|it|they|our|its|total|consolidated|in|for|during|prior|as|but|and|net|this|company|projected|forecasts?|anticipated|customers?|all|reported|by|operating|adjusted|product|services?|segment|revised|comparative|recurring|quarterly|annual|management)\b/i.test(
      text,
    )
  )
    return
  if (!/^[\p{Lu}\d][\p{L}\d&'.-]*(?:,? (?:[\p{Lu}\d][\p{L}\d&'.-]*|&|and|of|in)){0,6}$/u.test(text)) return
  return entityOf(text)
}

const metricPattern =
  /\b(?:(?:(?:total|net|consolidated)\s+){0,2}(?:revenues?|sales|turnover)|(?:research\s+(?:and|&)\s+development|r\s*(?:&|and)\s*d|research)(?:\s+(?:expenses?|spend(?:ing)?|expenditures?|costs?|investments?))?|(?:net\s+(?:income|profit|earnings)|operating\s+(?:income|profit)|income from operations|gross profit|operating cash flow|cash from operations|capital expenditures?|capex|total (?:assets|liabilities)|operating expenses?|income tax expense|headcount|employees))\b/gi

// A bounded, dimensioned grammar for reported *levels*, never an unqualified
// match of metric + first number. A delta like "rose $3m" is not a balance.
const amountPattern =
  /^(?:\(\s*)?[+-]?\s*(?:(?:(?:A|US|CA|C)?[$€£]|USD|EUR|GBP|CAD|AUD|JPY|CNY|INR|CHF|HKD|NZD|SEK|NOK|KRW|BRL|MXN|SGD)\s*)?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*(?:trillions?|billions?|millions?|thousands?|tn|bn|mn|mm|[kmbt])\b)?(?:\s+(?:USD|EUR|GBP|CAD|AUD|JPY|CNY|INR|CHF|HKD|NZD|SEK|NOK|KRW|BRL|MXN|SGD|dollars?)\b)?\)?/i
function amountAt(text: string, ctx: Context) {
  const token = text.match(amountPattern)?.[0]
  if (!token || (/^\d{4}$/.test(token.trim()) && periodOf(token))) return
  // Check after a greedy match. A trailing negative lookahead would let the
  // regex backtrack and read "$3m-$5m" as "$3" or silently drop a suffix.
  const remaining = text.slice(token.length)
  if (
    /^(?:[\p{L}\d%]|\s*[.,]\d|\s*%|\s+(?:percent|per|yen|euros?|pounds?|rupees?|japanese|chinese|indian|yuan)\b|\s*[-–—]\s*[$€£\d])/iu.test(
      remaining,
    )
  )
    return
  const amount = quantity(token, ctx.scale, true)
  if (typeof amount.value !== 'number') return
  if (
    !amount.unit &&
    !ctx.scale?.power &&
    !/[a-z]/i.test(token) &&
    !/^(\s*(?:[.,;]|$)|\s+(?:in|for|and|during)\s+)/i.test(remaining)
  )
    return
  const explicit = token.match(/\.(\d{1,6})\s*(million|billion|trillion)s?\b/i)
  const increment = explicit
    ? 10 ** ({ million: 6, billion: 9, trillion: 12 }[explicit[2].toLowerCase()]! - explicit[1].length)
    : undefined
  return { amount: increment ? { ...amount, increment } : amount, remaining }
}
const timeAfter =
  /^\s+(?:in|for|during|as of)\s+(?:the\s+)?((?:q[1-4]\s*)?(?:fy\s*|fiscal(?:\s+year)?\s*|year\s+)?(?:19|20|21)\d{2}(?:\s*q[1-4])?)\b/i
const metricPost =
  /^\s*(?:\((?:R&D|unaudited|loss)\)\s*)?(?:(?:(?:in|for|during)\s+)?(?:the\s+)?(?:q[1-4]\s*)?(?:fy\s*|fiscal(?:\s+year)?\s*|year ended [a-z]+ \d{1,2},?\s+|year\s+)?(?:19|20|21)\d{2}\s+)?(?:of|at|was reported at|was|were|totalled|totaled|total|totals|reached|amounted to|came to|stood at|(?:rose|grew|declined|decreased|fell|increased)(?:\s+(?:by\s+)?\d+(?:\.\d+)?%)? (?:to|from)|:|=)\s*/i
const qualified =
  /\b(?:not|no|never|required|adjusted|per (?:share|unit|employee)|non-GAAP|pro forma|constant currency|between|at least|less than|more than|over|up to|exceed(?:s|ed)?|nearly|at most|excluding|excluded)\b/i
const restricted =
  /\b(?:months?|weeks?) ended\b|\b(?:first|second|third|fourth|final|last|prior) quarter\b/i
// Avoid promoting a segment, a cost line or a growth figure to a consolidated
// level. A trailing parenthetical alias does not remove the qualifier.
function partialMetric(prefix: string) {
  // A recovery in the earnings of an investee or an affiliate can be
  // worded as a movement "to net income". It is not a group total.
  if (
    /\b(?:from|of|in) (?:our |the |unconsolidated |equity method )*(?:affiliates?|subsidiar(?:y|ies)|equity investees?|joint ventures?|associates?|operating segments?)\b/i.test(
      prefix,
    )
  )
    return true
  if (/\bnon[\s‐‑‒–—-]*$/iu.test(prefix)) return true
  if (
    /\b(?:increase|decrease|reduction|change|adjustment) (?:in|to) (?:annual |quarterly |total )*$/i.test(
      prefix,
    )
  )
    return true
  return /(?:percentage of|growth in|share of|contribution to|portion of|change in|increase in|decrease in|product|direct(?:[ -]to[ -]consumer)?|online|e[- ]?commerce|wholesale|franchise|subscription|services?|segment|international|domestic|cloud|cost of|department|operating|quarterly|deferred|unrecognized|lost|other|comparative|incremental)\s+$/i.test(
    prefix.replace(/\s*\([^()]{1,64}\)\s*$/, ' '),
  )
}
const lightVerb =
  /(?:^|\s)(spent|invested|reported|recorded|generated|posted|earned)\s+(.{1,55}?)(?:\s+(?:on|in|of))?\s*$/i
// $2023 million is a balance, not a second fiscal period. Strip only
// unambiguously dimensioned amounts when looking for contextual years.
function datesIn(text: string) {
  return [...text.matchAll(yearPattern)]
    .filter((m) => {
      if (!/^\d{4}$/.test(m[0])) return true
      const before = text.slice(Math.max(0, m.index - 10), m.index)
      const after = text.slice(m.index + 4, m.index + 20)
      return (
        !/(?:[$€£]|\b(?:USD|EUR|GBP|CAD|AUD|JPY|CNY|INR|CHF|HKD|NZD|SEK|NOK|KRW|BRL|MXN|SGD))\s*$/i.test(
          before,
        ) &&
        !/^(?:[.,]\d|\s*(?:thousands?|millions?|billions?|trillions?|USD|EUR|GBP|CAD|AUD)\b)/i.test(after)
      )
    })
    .map((m) => m[0])
}

function financial(text: string, quote: string, locator: string, ctx: Context): Entry[] {
  if (text.includes('?') || speculative.test(text) || qualified.test(text) || restricted.test(text))
    return []
  const matches = [...text.matchAll(metricPattern)]
  if (!matches.length) return []
  const dates = Array.from(new Set(datesIn(text).map(periodOf).filter(Boolean)))
  const entries: Entry[] = []
  let firstIssuer = issuer(text.slice(0, matches[0].index))
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i],
      metric = metricOf(m[0])
    if (!metric) continue
    const before = text.slice(0, m.index)
    const previous = before
      .split(/\s+(?:while|and|but|whereas|compared (?:with|to)|versus|vs\.?)\s+/i)
      .at(-1)!
    if (partialMetric(previous)) continue
    const after = text.slice(m.index + m[0].length, matches[i + 1]?.index)
    const operator = after.match(metricPost)?.[0]
    let entity = issuer(previous) || firstIssuer || ctx.entity
    let reading = operator ? amountAt(after.slice(operator.length), ctx) : undefined
    if (!reading) {
      // "We invested $1.5 million in R&D". Do not invert "spent more than $…".
      const reverse = previous.match(lightVerb)
      if (reverse && /^(?:spent|invested)$/i.test(reverse[1]) && metric !== 'R&D') continue
      if (!reverse && (!entries.length || !/\band\s+/i.test(before))) continue
      const parsed = amountAt(reverse ? reverse[2] : previous.trim(), ctx)
      if (!parsed || parsed.remaining.trim()) continue
      if (reverse) entity = issuer(previous.slice(0, reverse.index)) || entity
      reading = { amount: parsed.amount, remaining: after }
    }
    if (!isLevel(metric, reading.amount)) continue
    if (!firstIssuer) firstIssuer = entity
    // In a paired comparison a parenthetical EPS often separates the second
    // monetary level from its date. Keep the original quote and discard only
    // this exact secondary unit, never a second candidate for the level.
    const suffix = reading.remaining.replace(
      /^\s*,\s*or\s+[€£$]\s*\d+(?:\.\d+)?\s+per (?:diluted|basic) share\b/i,
      '',
    )
    const immediate = suffix.match(timeAfter)
    const leading = operator?.match(yearPattern)?.[0] || datesIn(previous).at(-1)
    const explicit = immediate ? periodOf(immediate[1]) : leading ? periodOf(leading) : undefined
    const tail = suffix.slice(immediate?.[0].length || 0)
    const comparison = tail.match(
      /^\s*,?\s*(?:compared (?:with|to)|versus|vs\.?|up from|down from|from|to|and)\s+/i,
    )
    const second = comparison ? amountAt(tail.slice(comparison[0].length), ctx) : undefined
    const secondTime = second?.remaining.match(timeAfter)
    const comparative = /\b(?:compared (?:with|to)|versus|vs\.?)\s*$/i.test(before)
    if (!explicit && (comparative || dates.length > 1 || secondTime)) continue
    const nextMetric = !!matches[i + 1] && /^\s+and\s+/i.test(tail) && second && !second.remaining.trim()
    if (/^\s+(?:to|and|or)\s+[$£€\d]/i.test(tail) && !secondTime && !nextMetric) continue
    const period = explicit || dates[0] || ctx.period
    entries.push(observation(metric, { period, entity }, reading.amount, quote, locator))
    if (second && secondTime && isLevel(metric, second.amount)) {
      const next = periodOf(secondTime[1])
      if (next !== period)
        entries.push(observation(metric, { entity, period: next }, second.amount, quote, locator))
    }
  }
  return entries
}

// For a field absent from the finance vocabulary, preserve its actual
// wording. Never project generic units (e.g. ms, MW or %) into dollars.
function measurement(text: string, quote: string, locator: string, ctx: Context): Entry | undefined {
  if (
    text.length > 195 ||
    qualified.test(text) ||
    speculative.test(text) ||
    restricted.test(text) ||
    text.match(metricPattern)
  )
    return
  const m = text.match(
    /^(?:the\s+)?([\p{L}\p{N}_ &\-./]{2,74}?)\s+(?:was|is|were|are|reached|totaled|stood at|increased to|fell to)\s+(.{1,100}?)\.?$/iu,
  )
  if (!m) return
  const time = m[2].match(
    /\s+(?:in|for|during)\s+((?:q[1-4]\s*)?(?:fy\s*|fiscal(?: year)?\s*)?(?:19|20|21)\d{2})$/i,
  )
  const amount = quantity(time ? m[2].slice(0, time.index) : m[2])
  if (typeof amount.value !== 'number') return
  const heading = m[1].match(yearPattern)
  if (heading && (heading.length > 1 || time)) return
  const metric = m[1]
    .replace(yearPattern, '')
    .trim()
    .replace(/\s+(?:in|for|during)$/i, '')
  if (!metric || /^(?:it|they|we|i|he|she|there|this|that|when|while|in|as)\b/i.test(metric)) return
  const period = time ? periodOf(time[1]) : heading ? periodOf(heading[0]) : ctx.period
  return observation(metric, { entity: ctx.entity, period }, amount, quote, locator)
}

export function claim(text: string, locator: string, ctx: Context): Entry[] {
  if (text.length > 1300) return []
  const speaker = text.replace(
    /^(?:chief (?:executive|financial) officer|CEO|CFO|COO|CTO|management|analyst):\s*/i,
    '',
  )
  const status = polarity(speaker, text, locator, ctx) || measurement(speaker, text, locator, ctx)
  return status ? [status] : financial(speaker, text, locator, ctx)
}

export function field(quote: string, locator: string, ctx: Context): Entry | undefined {
  const pair = quote.match(/^(?:[-*]\s+)?([^=:\t]{1,96}?)\s*(?::|=|\t)\s*(.{1,512})$/u)
  const copula =
    pair || quote.match(/^([\p{L}\p{N}_ &\-./]{2,64}?)\s+(?:is|was|are|were)\s+(.{1,128}?)\.?$/iu)
  if (!copula || !copula[1].trim() || !copula[2].trim() || copula[2].startsWith('//')) return
  const raw = copula[1].trim()
  // Wrapped prose often starts mid-sentence: “to: the ...”. A connector
  // is not a metric and would consume the 'to' in a user’s date range.
  if (/^(?:to|from|for|of|the|at|on|over|through|in|with|and|or)$/i.test(raw) && /^\p{L}/u.test(copula[2]))
    return
  if (/^by$/i.test(raw) && /^[/]s[/]/i.test(copula[2].trim())) return
  // Announcement prose, web links, footnotes and unlabeled calendar
  // invitations are not comparable measurements across annual reports.
  if (
    /^(?:www\.|https?:\/\/|\([a-z]\)$)/i.test(copula[2]) ||
    (/^(?:date|time)$/i.test(raw) && /[a-z]{3}/i.test(copula[2]))
  )
    return
  if (
    /^(?:CEO|CFO|CTO|COO|management|analyst|speaker\s+\d+|company|issuer|entity|fiscal year|year|period|units)$/i.test(
      raw,
    )
  )
    return
  const periods = raw.match(yearPattern)
  const period = periods?.length === 1 ? periodOf(periods[0]) : ctx.period
  const clean = raw
    .replace(yearPattern, '')
    .trim()
    .replace(/\s+(?:in|for|during)$/i, '')
  if (!clean) return
  const match = [...clean.matchAll(metricPattern)].at(-1)
  const metric = match && match.index + match[0].length === clean.length ? metricOf(match[0]) : undefined
  const company = metric && match ? issuer(clean.slice(0, match.index)) : undefined
  if (
    match &&
    (speculative.test(raw) ||
      qualified.test(raw) ||
      restricted.test(raw) ||
      partialMetric(clean.slice(0, match.index)) ||
      /\b(?:ratio|growth|percentage|per|change|cost of|share of)\b/i.test(raw))
  )
    return
  if (match && !pair) return // financial prose requires the more conservative grammar above
  const entity = company || ctx.entity
  const amount = quantity(copula[2], metric ? ctx.scale : undefined, !!metric)
  if (typeof amount.value === 'string' && (raw.split(/\s+/).length > 6 || copula[2].length > 120)) return
  if (metric && !isLevel(metric, amount)) return
  if (
    !pair &&
    (typeof amount.value !== 'number' || (periods && periods.length > 1) || speculative.test(raw))
  )
    return
  if (typeof amount.value === 'number' && (entity || ctx.period) && !raw.includes('·'))
    return observation(metric || clean, { entity, period }, amount, quote, locator)
  if (metric && company && typeof amount.value === 'number')
    return observation(metric, { entity, period }, amount, quote, locator)
  return {
    label: raw,
    ...amount,
    quote,
    locator,
    entity,
    period,
    metric,
    assertion: typeof amount.value === 'number' ? 'measure' : 'statement',
  }
}
