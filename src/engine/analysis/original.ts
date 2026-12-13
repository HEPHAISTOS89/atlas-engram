import type { Entry, Evaluation, Ref, Source } from '../model.ts'

// Do not use intake, the catalog or the expression evaluator for this pass.
// Audit the stored text layer, not the authenticity of the original document.
// A partial check cannot establish an ambiguous period, unit or attribution.
type Outcome = 'different' | 'cell' | 'line' | 'unsupported'
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()
function rowFields(s: string, separator: string) {
  const fields: string[] = []
  let quoted = false,
    field = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && ch === separator) {
      fields.push(field.trim())
      field = ''
    } else field += ch
  }
  if (quoted) return []
  return [...fields, field.trim()]
}
function magnitude(label: string) {
  const scales = [/\b(?:thousands?|000s)\b/i, /\bmillions?\b/i, /\bbillions?\b/i, /\btrillions?\b/i]
  const hits = scales.flatMap((r, i) => (r.test(label) ? [3 * (i + 1)] : []))
  return hits.length === 1 ? hits[0] : hits.length ? undefined : 0
}
function amount(token: string, units: string, value: number, denomination?: string): Outcome {
  const declared = units + ' ' + token
  const currencies = [
    ['USD', /\b(?:USD|United States dollars?|U\.?S\.? dollars?)\b|\bUS\s*\$/i] as const,
    ['CAD', /\b(?:CAD|Canadian dollars?)\b|\bCA?\$/i] as const,
    ['EUR', /\b(?:EUR|euros?)\b|€/i] as const,
    ['GBP', /\bGBP\b|£/i] as const,
  ].filter(([, pattern]) => pattern.test(declared))
  if (
    currencies.length === 1 &&
    denomination &&
    /^(?:USD|CAD|EUR|GBP)$/.test(denomination) &&
    currencies[0][0] !== denomination
  )
    return 'different'

  const raw = token
    .replace(/[−]/g, '-')
    .replace(/\s/g, '')
    .replace(/^(?:US|CA|C|A)?[$£€]/i, '')
  const m = raw.match(
    /^([(+\-]?)(?:(?:USD|CAD|GBP|EUR)|[$£€])?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)(\)?)(%|[A-Z]{3}|thousands?|millions?|billions?)?$/i,
  )
  if (!m || (m[1] === '(') !== (m[3] === ')')) return 'line'
  const exponent = magnitude(units + ' ' + (m[4] || ''))
  if (exponent === undefined) return 'line'
  const sign = m[1] === '(' || m[1] === '-' ? '-' : ''
  const actual = Number(sign + m[2].replaceAll(',', '') + 'e' + exponent)
  return actual === value ? 'cell' : 'different'
}

function csv(d: Source, rows: string[], x: Entry): Outcome {
  const pos = x.locator.match(/^Record \d+ · (.+) · Line (\d+)$/)
  if (!pos) return 'unsupported'
  const start = Number(pos[2]) - 1
  const quote = rows.slice(start, start + 1 + (x.quote.match(/\n/g) || []).length).join('\n')
  if (quote !== x.quote) {
    // For very wide rows ingestion preserves one cell instead of the full row.
    return quote.length > 1024 && quote.includes(x.quote) ? 'line' : 'different'
  }
  if (typeof x.value !== 'number') return 'line'
  const header = rows.find((s) => !!s.trim()) || ''
  const encodings = [',', ';', '\t', '|'].map((delim) => ({ delim, keys: rowFields(header, delim) }))
  const shape = encodings.filter(({ keys }) => keys.length > 1 && keys.includes(pos[1]))
  if (shape.length !== 1) return 'line'
  const { delim, keys } = shape[0]
  const values = rowFields(quote, delim),
    cell = keys.indexOf(pos[1])
  if (values.length !== keys.length) return 'line'
  const year = pos[1].match(/^(?:FY\s*)?((?:19|20)\d\d)$/i)
  if (year && x.period && !x.period.endsWith(year[1])) return 'different'
  const unitIndex = keys.findIndex((k) => /^(?:units?|currency)$/i.test(k))
  const labelIndex = keys.findIndex((k) => /^(?:metric|label|description|measure|field)$/i.test(k))
  // Re-read the printed header. Do not consume a scale inferred by intake.
  const absolute =
    year &&
    keys.slice(1).every((k) => /^(?:FY\s*)?(?:19|20)\d\d$/i.test(k)) &&
    /(?:^|[ (])in\s+(?:thousands?|millions?|billions?|trillions?)\b/i.test(keys[0]) &&
    /^(?:(?:as of or for the )?(?:years? ended )?[a-z]+\s+\d{1,2},?\s*)?\(?\s*(?:(?:amounts?|USD|CAD|GBP|EUR|US\$|CA?\$|\$|£|€|dollars?) )?in\s+(?:thousands?|millions?|billions?|trillions?)(?: of dollars?)?(?: at year end)?\s*\)?$/i.test(
      keys[0],
    )
  const exception =
    absolute &&
    (/%$/.test(values[cell].trim()) ||
      /%|\b(?:ratios?|per (?:basic |diluted |common )?shares?|percent(?:age)?|margins?|rates?|eps|yield|basis points?|employees?|headcount)\b/i.test(
        values[0],
      ))
  const units = [
    absolute && !exception ? keys[0] : '',
    keys[cell],
    values[unitIndex],
    values[labelIndex],
    !exception && d.note?.match(/(?:unit: |extract in )([^·.]+)/i)?.[1],
  ]
    .filter(Boolean)
    .join(' ')
  // Restored copies can have lost their scale annotations. Do not infer
  // thousands merely because the asserted value happens to be 1,000x larger.
  if (/^Restored copy/.test(d.note || '') && !magnitude(units)) return 'line'
  if (/\b(?:k|mn|bn|mm|m|b|[A-Z]{3}m)\b/.test(units) || /[A-Za-z]{3}[( ]?(?:000|000s)\b/i.test(units))
    return 'line'
  return amount(values[cell], units, x.value, x.unit)
}

// Independently locate unambiguous year columns. For a mixed quarterly +
// annual statement, the last year block represents the annual figures only
// when both headers and their order explicitly support that interpretation.
function statement(rows: string[], x: Entry, line: string): Outcome {
  if (typeof x.value !== 'number' || !x.period) return 'line'
  const m = x.locator.match(/ \(header (\d+)(?:–(\d+))?, units (\d+)\b/)
  const year = x.period.match(/^FY(\d{4})$/)?.[1]
  if (!m || !year) return 'line'
  const units = rows[Number(m[3]) - 1]
  if (!units || !magnitude(units)) return 'line'
  const h = rows.slice(Number(m[1]) - 1, Number(m[2] || m[1])).join(' ')
  const data = line.replace(/\(notes?\s+[\d, ]+\)/gi, '').replace(/(?:US|CA|C|A)?\$\s*/g, '')
  const tail = data.match(
    /(?:^|\s)((?:\(?[-−]?\d[\d,]*(?:\.\d+)?\)?\s+){1,7}\(?[-−]?\d[\d,]*(?:\.\d+)?\)?)$/,
  )
  if (!tail) return 'line'
  const cells = tail[1].split(/\s+/)
  const dates = h.match(/\b(?:19|20)\d{2}\b/g)?.slice(-cells.length)
  if (!dates || dates.length !== cells.length) return 'line'
  const at = dates.lastIndexOf(year)
  if (at < 0) return 'different'
  if (new Set(dates).size !== dates.length) {
    if (
      !/\b(?:three|3) months\b.+\b(?:years?|(?:twelve|12) months)\b/i.test(h) ||
      cells.length % 2 !== 0 ||
      at < cells.length / 2 ||
      dates.slice(cells.length / 2).join() !== dates.slice(0, cells.length / 2).join()
    )
      return 'line'
  } else if (/\b(?:months|quarter)\b/i.test(h)) return 'line'
  return amount(cells[at], units, x.value, x.unit)
}

function original(d: Source, pages: string[][], x: Entry): Outcome {
  if (d.format === 'CSV') return csv(d, pages[0], x)
  if (!['Text', 'PDF', 'Markdown'].includes(d.format)) return 'unsupported'
  const pos = x.locator.match(/^(?:Page (\d+) · )?Line (\d+)(?:–(\d+))?(?: · |$)/)
  if (!pos) return 'unsupported'
  const page = pages[Number(pos[1] || 1) - 1],
    last = Number(pos[3] || pos[2])
  if (!page || last > page.length) return 'different'
  const quote = clean(page.slice(Number(pos[2]) - 1, last).join(' '))
  if (!clean(x.quote) || !quote.includes(clean(x.quote))) return 'different'
  if (typeof x.value === 'number' && !pos[3] && !x.locator.includes('(header ')) {
    const pair = /^([^:=]{1,140})\s*[:=]\s*([^:=]{1,110})$/.exec(quote)
    if (pair && clean(x.quote) === quote) {
      const annotation = pair[1].match(/[(\[]([^()[\]]+)[)\]]\s*$/)?.[1] || ''
      const fallback = d.note?.match(/(?:unit: |extract in )([^·.]+)/i)?.[1] || ''
      if (!/\b(?:k|mn|bn|mm|m|b|tn|[A-Z]{3}m)\b/i.test(annotation + ' ' + fallback + ' ' + pair[2]))
        return amount(pair[2], annotation + ' ' + fallback, x.value, x.unit)
    }
  }
  return statement(page, x, quote)
}

export function readOriginals(e: Evaluation, refs: Ref[]) {
  let lines = 0,
    cells = 0,
    unsupported = 0
  const documents = new Map<Source, string[][]>()
  for (const ref of refs) {
    const d = e.byId.get(ref.doc),
      x = d?.entries[ref.index]
    if (!d || !x || e.state.get(ref.doc) !== 'Available') return { ok: false, lines, cells, unsupported }
    if (!documents.has(d))
      documents.set(
        d,
        (d.format === 'PDF' ? d.text.split('\f') : [d.text]).map((page) => page.split('\n')),
      )
    const r = original(d, documents.get(d)!, x)
    if (r === 'different') return { ok: false, lines, cells, unsupported }
    if (r === 'unsupported') unsupported++
    else {
      lines++
      if (r === 'cell') cells++
    }
  }
  return { ok: true, lines, cells, unsupported }
}
