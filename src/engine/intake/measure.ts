import type { Entry } from '../model.ts'

// Numbers in the graph are base quantities. Share the same strict parser across
// CSV, prose, and copied statements; retain the raw quotation in the Entry.
type Quantity = Pick<Entry, 'value' | 'unit'>
type Scale = { unit: string; power: number }
const currencies: Record<string, string> = {
  $: 'USD',
  US$: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  C$: 'CAD',
  CA$: 'CAD',
  A$: 'AUD',
}
const code = /^(?:USD|EUR|GBP|CAD|AUD|JPY|CNY|INR|CHF|HKD|NZD|SEK|NOK|KRW|BRL|MXN|SGD)$/i
export const currencyOf = (token: string) =>
  currencies[token.toUpperCase()] || (code.test(token) ? token.toUpperCase() : '')
const magnitude = /^(?:k|thousands?|m|mn|mm|millions?|b|bn|billions?|t|tn|trillions?)$/i
export function scaleOf(raw: string, financial = false): Scale | undefined {
  const text = raw
    .trim()
    .replace(/^(?:amounts?\s+)?in\s+/i, '')
    .replace(/\s+in\s+/i, ' ')
    .replace(/U\.?S\.?\s+dollars?/i, 'USD')
    .replace(/\bdollars?\b/i, 'USD')
    .replace(/\bUS\s*\$/i, 'US$')
    .replace(/([€$£])/g, '$1 ')
    .trim()
  if (!text) return { unit: '', power: 0 }
  let unit = '',
    power = 0
  const tokens = text.split(/\s+/)
  for (const token of tokens) {
    const coin = currencyOf(token)
    if (coin) {
      if (unit && unit !== coin) return
      unit = coin
    } else if (magnitude.test(token) && (financial || token.length > 2 || tokens.length > 1)) {
      if (power) return
      power = /^(?:k|thousand)/i.test(token) ? 3 : /^m/i.test(token) ? 6 : /^b/i.test(token) ? 9 : 12
    } else if (tokens.length === 1 && /^(?:%|[\p{L}µ°²³/]{1,18})$/u.test(token)) unit = token
    else return
  }
  return { unit, power }
}

export function combineScale(a: Scale, b: Scale): Scale | undefined {
  if ((a.unit && b.unit && a.unit !== b.unit) || (a.power && b.power && a.power !== b.power)) return
  return { unit: a.unit || b.unit, power: a.power || b.power }
}

export const dimensionless: Scale = { unit: '', power: 0 }
// Do not treat malformed grouping, dates, unsafe magnitudes or identifiers as numbers.
export function quantity(raw: string, context: Scale = dimensionless, financial = false): Quantity {
  const original = raw.trim()
  const invalid = { value: original }
  if (original.length > 104) return invalid
  const body = original
    .replace(/−/g, '-')
    .replace(/^(US\$|CA\$|C\$|A\$|[$£€]|[a-z]{3})\s*\(([\d,.]+)\)$/i, '($1$2)')
  const negative = body.startsWith('(') && body.endsWith(')')
  const literal = negative ? body.slice(1, -1).trim() : body
  const number = literal.match(
    /^([+-]?)\s*((?:US|CA|C|A)?[$£€]|[A-Z]{3})?\s*([+-]?)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)\s*(.*?)$/i,
  )
  if (!number || /^0\d/.test(number[4])) return invalid
  const [, signA, prefix = '', signB, amount, postfix] = number
  if (prefix && !code.test(prefix) && !currencies[prefix.toUpperCase()]) return invalid
  if ((signA && signB) || (negative && (signA || signB))) return invalid
  // Spaced '2 m' is meters, not millions, unless a monetary context exists.
  const inline = scaleOf([prefix, postfix].filter(Boolean).join(' '), financial || code.test(context.unit))
  if (!inline) return invalid
  const scale = combineScale(context, inline)
  if (!scale) return invalid
  const sign = negative ? '-' : signA || signB
  // Decimal exponentiation through the parser avoids artefacts such as 1.005*1e6.
  const decimal = amount.replaceAll(',', '')
  if (decimal.replace('.', '').replace(/^0+|0+$/g, '').length > 16) return invalid
  const value = Number(sign + decimal + 'e' + scale.power)
  return !Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER
    ? invalid
    : { value, unit: scale.unit }
}

// Do not turn percentage growth, missing markers or mixed units into levels.
export function isLevel(metric: string, amount: Quantity) {
  if (typeof amount.value !== 'number') return false
  if (!amount.unit) return true
  if (metric === 'Employees') return /^(?:staff|people|employees)$/i.test(amount.unit)
  return code.test(amount.unit)
}

export type Context = {
  entity?: string
  period?: string
  scale?: Scale
  localDollar?: boolean
  mixedScale?: boolean
}
const metrics: [RegExp, string][] = [
  [/^(?:(?:total|consolidated|net)\s+)*(?:(?:operating )?revenue(?:s)?|sales|turnover)$/, 'Revenue'],
  [
    /^(?:(?:research (?:and|&) development|r\s*&\s*d|r and d) ?(?:expenses?|costs?|expenditures?|spend(?:ing)?|investments?)?|research (?:spend(?:ing)?|expenditures?|expenses?|costs?))$/,
    'R&D',
  ],
  [/^(?:consolidated )?net (?:income(?: \(loss\))?|profit|earnings)$/, 'Net income'],
  [/^(?:operating (?:profit|income)|income from operations)$/, 'Operating income'],
  [/^gross profit$/, 'Gross profit'],
  [/^gross margin$/, 'Gross margin'],
  [/^cost of (?:sales|goods sold)$/, 'Cost of sales'],
  [/^cost of revenues?$/, 'Cost of revenue'],
  [
    /^(?:operating cash flow|cash from operations|net cash provided by operating activities)$/,
    'Cash from operations',
  ],
  [/^(?:capex|capital expenditures?)$/, 'Capital expenditures'],
  [/^total assets$/, 'Total assets'],
  [/^total liabilities$/, 'Total liabilities'],
  [/^(?:total )?operating expenses?$/, 'Operating expenses'],
  [/^income tax expense$/, 'Income tax expense'],
  [/^(?:number of employees|employees|headcount)$/, 'Employees'],
]
export function metricOf(raw: string) {
  const normalized = raw.toLowerCase().replace(/\s+/g, ' ').trim()
  return metrics.find(([re]) => re.test(normalized))?.[1]
}
export function entityOf(raw: string) {
  // Never perform fuzzy equivalence on similar issuers. Only strip common
  // corporate designators from an explicit issuer, not arbitrary claim subjects.
  const name = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[’']s$/i, '')
    .replace(/,?\s+(?:inc(?:orporated)?|corp(?:oration)?|ltd|limited|plc|llc)\.?$/i, '')
    .trim()
  if (!name || name.length > 86 || name.includes('·') || /[\n\r\f\t]/.test(raw)) return undefined
  return name
}
const yearToken = String.raw`(?:fy\s*|(?:fiscal\s+)?year\s+|fiscal\s+)?((?:19|20|21)\d{2})`
const period = new RegExp('^(?:q([1-4])\\s*)?' + yearToken + '(?:\\s*q([1-4]))?$', 'i')
export function periodOf(raw: string) {
  const match = raw.trim().match(period)
  if (!match || (match[1] && match[3])) return
  const q = match[1] || match[3]
  return (q ? 'Q' + q + ' ' : '') + 'FY' + match[2]
}
export function metricLabel(metric: string, context: Context) {
  return (
    (context.entity ? context.entity + ' · ' : '') + metric + (context.period ? ' ' + context.period : '')
  )
}
export function observation(
  metric: string,
  ctx: Context,
  amount: Quantity,
  quote: string,
  locator: string,
): Entry {
  return {
    label: metricLabel(metric, ctx),
    metric,
    entity: ctx.entity,
    period: ctx.period,
    ...amount,
    quote,
    locator,
    assertion: 'measure',
  }
}

// ISO/fiscal years supplied as part of a column heading are stronger than
// inferring periods from publication dates. Never alias quarters into years.
export function columnDate(label: string) {
  const end = label.match(/^(.+?)\s+((?:Q[1-4]\s*)?(?:FY\s*)?(?:19|20|21)\d{2})$/i)
  const start = label.match(/^((?:Q[1-4]\s*)?(?:FY\s*)?(?:19|20|21)\d{2})\s+(.+)$/i)
  if (end && start) return { name: label }
  if (end) return { name: end[1], period: periodOf(end[2]) }
  if (start) return { name: start[2], period: periodOf(start[1]) }
  return { name: label }
}

export function splitHeading(raw: string) {
  const text = raw.trim().replace(/\s+/g, ' ')
  const pattern = text.match(/^(.+?)\s*[(\[]([^)\]]{1,32})[)\]]$/)
  if (pattern) {
    const scale = scaleOf(pattern[2], Boolean(metricOf(pattern[1])))
    if (scale && (scale.power || scale.unit === '%' || code.test(scale.unit)))
      return { label: pattern[1], scale }
  }
  return { label: text, scale: dimensionless }
}
