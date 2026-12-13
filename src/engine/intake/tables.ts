import { denomination, type Alignment } from './statements.ts'
import Papa from 'papaparse'
import type { Entry } from '../model.ts'
import { normalize, unique } from '../model.ts'
import type { Context } from './measure.ts'
import {
  columnDate,
  currencyOf,
  combineScale,
  dimensionless,
  entityOf,
  isLevel,
  metricOf,
  observation,
  periodOf,
  quantity,
  scaleOf,
  splitHeading,
} from './measure.ts'

// A record's row in the original file is the citation, not a paraphrase of the
// column/value pair. Papa's cursor accounts for quoted commas and newlines.
type RecordLine = { row: string[]; quote: string; line: number }
function scopedMetric(metric: string, group?: string) {
  if (!group || /^(?:total|consolidated|company total|total company)$/i.test(group)) return metric
  return group + ' ' + metric
}
function records(text: string) {
  const records: RecordLine[] = []
  let cursor = 0,
    line = 1
  // Ignore blanks only while detecting the dialect. The real pass must
  // consume every line to keep the original record boundaries.
  const sample = Papa.parse<string[]>(text.slice(0, 16384), {
    delimitersToGuess: [',', ';', '\t', '|'],
    skipEmptyLines: 'greedy',
    preview: 1,
  })
  Papa.parse<string[]>(text, {
    delimiter: sample.meta.delimiter,
    skipEmptyLines: false,
    step({ data, errors, meta }) {
      if (errors.length) throw Error('CSV: ' + errors[0].message)
      const end = meta.cursor
      const raw = text.slice(cursor, end)
      const quote = raw.replace(/\n$/, '')
      if (data.some((f) => f.trim())) records.push({ row: data, quote, line })
      line += (raw.match(/\n/g) || []).length
      cursor = end
    },
  })
  return records
}
// Some exported annual tables put the scale in the top-left stub.
// Restrict this to annual columns. Don't treat a measure like "Revenue
// (millions)" as a global unit declaration, or scale ratios and EPS.
function tableUnit(headings: string[]) {
  if (!headings.slice(1).every((h) => /^FY\d{4}$/.test(periodOf(h) || ''))) return
  const stub = headings[0]
    .trim()
    .replace(
      /^(?:(?:as of or for the )?years? ended )?(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2},?\s*/i,
      '',
    )
    .replace(/^\(\s*(.+?)\s*\)$/, '$1')
    .replace(/\s+at year end$/i, '')
    .trim()
  const m = stub.match(
    /^(?:(amounts?|USD|CAD|GBP|EUR|(?:US|CA|C)?\$|£|€|dollars?)\s+)?in\s+(thousands?|millions?|billions?|trillions?)(?:\s+of\s+(dollars?))?$/i,
  )
  if (!m) return
  const scale = scaleOf([m[1]?.replace(/^amounts?$/i, ''), m[3], m[2]].filter(Boolean).join(' '), true)
  if (!scale) throw Error('Ambiguous amount scale in table heading.')
  return scale
}
export function csv(text: string, context: Context, push: (e: Entry) => void) {
  const [header, ...rows] = records(text)
  if (!header || !rows.length || header.row.length < 2)
    throw Error('CSV needs a header, two or more columns and at least one data row.')
  const headings = header.row.map((h) => h.trim()),
    names = headings.map(normalize)
  if (!names[0] && headings.slice(1).every((h) => periodOf(h))) {
    headings[0] = 'Metric'
    names[0] = 'metric'
  }
  if (headings.some((h) => !h || h.length > 96) || unique(names).length !== headings.length)
    throw Error('Use unique column names between 1 and 96 characters.')
  const declared = tableUnit(headings)
  if (declared) names[0] = 'metric'
  const columns = headings.map(splitHeading)
  const col = (...aliases: string[]) => names.findIndex((s) => aliases.includes(s))
  const key = col(
      'key',
      'field',
      'name',
      'label',
      'metric',
      'claim',
      'measure',
      'item',
      'line item',
      'description',
    ),
    value = col('value', 'amount'),
    unit = col('unit', 'units', 'currency'),
    company = col('entity', 'company', 'issuer', 'organization', 'organisation', 'ticker'),
    division = col('segment', 'business unit', 'division', 'operating segment'),
    quarter = col('quarter', 'fiscal quarter', 'qtr', 'fiscal_quarter'),
    year = col('year', 'fiscal year', 'fy', 'period', 'fiscal_year', 'fiscal period')
  const tidy = key !== -1 && value !== -1
  const vertical = key !== -1 && columns.some((c) => periodOf(c.label))
  rows.forEach(({ row, quote, line }, i) => {
    const name = 'CSV record ' + (i + 2)
    if (row.length !== headings.length) throw Error(name + ' has a different column count.')
    if (row.some((v) => v.length > 4096)) throw Error('CSV cells may not exceed 4,096 characters.')
    const id = row[tidy || vertical ? key : 0].trim()
    if (!id || id.length > 140) throw Error(name + ' needs a row label of 1–140 characters.')
    const entity = company === -1 ? context.entity : entityOf(row[company])
    const group = division === -1 ? undefined : row[division].trim()
    if (division !== -1 && (!group || group.length > 80 || /[·\n\r\t]/.test(group)))
      throw Error(name + ' needs a segment name of 1–80 characters.')
    let period = year === -1 ? context.period : periodOf(row[year])
    if (company !== -1 && !entity) throw Error(name + ' needs a company name of 1–86 characters.')
    if (year !== -1 && !period)
      throw Error(name + ' needs an unambiguous year or quarter (e.g. FY2025 or Q1 FY2025).')
    if (quarter !== -1) {
      const q = row[quarter].trim()
      const number = q.match(/^Q?([1-4])$/i)?.[1]
      const dated = number && period ? 'Q' + number + ' ' + period.slice(-6) : periodOf(q)
      if (!dated?.startsWith('Q') || (period && period !== dated && period !== dated.slice(-6)))
        throw Error(name + ' needs a quarter and matching year (e.g. Q2 and 2024).')
      period = dated
    }
    const units = unit === -1 ? undefined : scaleOf(row[unit])
    if (unit !== -1 && !units) throw Error(name + ' has unrecognized units.')
    const exceptional =
      !!declared &&
      /\b(?:ratios?|per (?:common |diluted |basic )?shares?|percent(?:age)?|margins?|rates?|eps|yield|basis points?|employees?|headcount)\b|%/i.test(
        id,
      )
    const sourceScale = combineScale(context.scale || dimensionless, declared || dimensionless)
    const scale = exceptional
      ? dimensionless
      : sourceScale && combineScale(sourceScale, units || dimensionless)
    if (!scale) throw Error(name + ' conflicts with the specified source units.')
    row.forEach((raw, k) => {
      const rowLabel = k === 0 && company === -1 && !metricOf(columns[0].label)
      if (
        !raw.trim() ||
        (tidy
          ? k !== value
          : k === company ||
            k === division ||
            k === year ||
            k === quarter ||
            k === unit ||
            k === key ||
            rowLabel)
      )
        return
      const col = columns[k]
      const columnYear = periodOf(col.label)
      const field = tidy || (vertical && columnYear) ? splitHeading(id) : col
      const dated = columnDate(field.label)
      const metric = metricOf(dated.name)
      if (
        (year !== -1 || quarter !== -1) &&
        (dated.period || columnYear) &&
        (dated.period || columnYear) !== period
      )
        throw Error(name + ' disagrees with the column year.')
      const rowScale = combineScale(scale, field.scale)
      const matched = rowScale && combineScale(rowScale, col.scale)
      if (!matched) throw Error(name + ' has incompatible row and column units.')
      const amount = quantity(raw, declared && raw.trim().endsWith('%') ? dimensionless : matched, !!metric)
      const implicit =
        year === -1 && quarter === -1 && company === -1 && !tidy && !vertical && dated.period
          ? entityOf(id)
          : undefined
      const scope = { entity: entity || implicit, period: columnYear || dated.period || period }
      const locator = 'Record ' + (i + 2) + ' · ' + headings[k] + ' · Line ' + line
      // Do not repeat a multi-kilobyte row for each cell of a wide sheet.
      const evidence = quote.length <= 1024 ? quote : raw.replaceAll('"', '""')
      if (metric && !isLevel(metric, amount)) {
        // Preserve unknowns verbatim. Never use a dash, percentage, or string as
        // the value of a monetary level in the graph.
        push({ label: field.label, value: raw, quote: evidence, prose: true, locator, ...scope })
      } else if ((scope.entity || scope.period || group) && metric) {
        push(observation(scopedMetric(metric, group), scope, amount, evidence, locator))
      } else if (
        typeof amount.value === 'number' &&
        scope.period &&
        (scope.entity || vertical || tidy || quarter !== -1 || headings.length === 2)
      ) {
        push(observation(scopedMetric(dated.name, group), scope, amount, evidence, locator))
      } else {
        // Keep existing arbitrary field names and general wide table layouts.
        const label = tidy || headings.length === 2 ? id : id + ' · ' + headings[k]
        const qualified = tidy
          ? (scope.entity ? scope.entity + ' · ' : '') + label + (scope.period ? ' ' + scope.period : '')
          : label
        push({
          label: qualified,
          ...amount,
          quote: evidence,
          locator,
          entity: scope.entity,
          period: scope.period,
          metric,
          assertion: typeof amount.value === 'number' ? 'measure' : 'statement',
        })
      }
    })
  })
}

const delimited = (line: string) =>
  line
    .replace(/^\s*\|/, '')
    .replace(/\|\s*$/, '')
    .split(/[|\t]/)
    .map((s) => s.trim())
function periodHeaders(line: string) {
  if (!line || line.length > 380) return
  const source = line.replace(/[*_]/g, '')
  // Reject quarterly, YTD and mixed period headings unless explicitly labeled Qn FYyyyy.
  if (/\b(?:months?|weeks?|quarters?|YTD)\b/i.test(source)) return
  const body = source.replace(/^(?:(?:fiscal )?years? ended\b(?:\s+[a-z]+\s+\d{1,2},?)?)\s*/i, '')
  let labels: string[]
  if (/[|\t]/.test(body)) {
    labels = delimited(body)
    if (!periodOf(labels[0])) labels.shift()
  } else {
    const s = body.replace(/^((?:metric|item|year)\s+)/i, '').replace(/\bFY\s+(?=\d{4})/gi, 'FY')
    labels = s.split(/\s+/)
  }
  const periods = labels.map(periodOf)
  if (
    periods.length >= 2 &&
    periods.length <= 25 &&
    periods.every((x): x is string => !!x) &&
    unique(periods).length === periods.length
  )
    return periods
}
function rowFields(line: string) {
  const normalized = line.replace(/\*{2}/g, '').trim()
  if (!normalized || normalized.length > 1500) return
  let fields: string[]
  if (/[|\t]/.test(normalized)) {
    fields = delimited(normalized)
  } else {
    const start = normalized.search(/\s+(?=[€£$\d(–—-])/)
    if (start < 0) return
    const values = normalized
      .slice(start)
      .trim()
      .replace(/([€$£])\s+/g, '$1')
      .replace(/\s+%/g, '%')
      .replace(/\(\s*(\d[\d.,]*)\s*\)/g, '($1)')
    fields = [normalized.slice(0, start), ...values.split(/\s+/)]
  }
  const { label, scale } = splitHeading(fields[0])
  const metric = metricOf(label)
  return { metric, label, scale, cells: fields.slice(1) }
}

// Some consolidated statements print the subtotal without its row label.
// It is evidence only when *all* columns reconcile exactly with two or
// more distinct component rows in a bounded, immediately adjacent section.
function subtotal(lines: string[], header: number, columns: number) {
  const sums = Array<number>(columns).fill(0)
  const labels = new Set<string>()
  for (let i = header + 1; i < Math.min(header + 10, lines.length); i++) {
    const text = lines[i].trim()
    if (!text || alternative.test(text)) return
    const total = /^[\d$]/.test(text)
    const row = rowFields(total ? 'Revenue ' + text : text)
    if (!row || row.cells.length !== columns || row.scale.power || row.scale.unit) return
    const values = row.cells.map((c) => quantity(c, dimensionless, true))
    if (!values.every((v) => typeof v.value === 'number' && Number.isSafeInteger(v.value) && !v.unit))
      return
    if (total) {
      if (labels.size >= 2 && values.every((v, j) => v.value === sums[j])) return { line: i, row }
      return
    }
    const label = normalize(row.label)
    if (row.metric || labels.has(label) || !/^[-a-z& ]+$/i.test(label)) return
    labels.add(label)
    values.forEach((v, j) => (sums[j] += Number(v.value)))
    if (!sums.every(Number.isSafeInteger)) return
  }
}

function statementRow(line: string) {
  return rowFields(line.trim().replace(/\s+\(note \d+[a-z]?\)(?=\s+[$\d(])/i, ''))
}

// “Earnings” alone is ambiguous. A printed row qualifies as consolidated
// net income only directly below pretax income and the tax expense, when
// the accounting identity holds on every column. Never use the attribution
// to common shareholders as the consolidated amount.
function tiesAfterTax(lines: string[], i: number, cells: string[]) {
  const pretax = statementRow(lines[i - 2]),
    tax = statementRow(lines[i - 1])
  if (
    !pretax ||
    !tax ||
    !/^(?:earnings|income) before income taxes$/i.test(pretax.label) ||
    tax.metric !== 'Income tax expense' ||
    pretax.cells.length !== cells.length ||
    tax.cells.length !== cells.length ||
    pretax.scale.power ||
    tax.scale.power ||
    pretax.scale.unit ||
    tax.scale.unit
  )
    return false
  return cells.every((raw, j) => {
    const values = [pretax.cells[j], tax.cells[j], raw].map((c) => quantity(c, dimensionless, true))
    if (!values.every((v) => !v.unit && Number.isSafeInteger(v.value))) return false
    const [gross, expense, net] = values.map((v) => Number(v.value))
    return gross - Math.abs(expense) === net
  })
}

// This cue often appears in a caption *before* the unit note. Pro forma
// results, forecasts and as-if combinations are not issuer-level actuals.
const alternative =
  /\b(?:pro[\s-]?forma|as if|non[\s-]?GAAP|adjusted|forecasts?|projections?|hypothetical|estimates?|guidance|scenarios?)\b/i
const tableMarker = /^table\s+\d+(?: · iXBRL ([A-Z]{3} (?:thousands|millions|billions)))?$/i
type Heading = { name: string; line: number }
function heading(line: string, index: number): Heading | undefined {
  const name = line.replace(/\*{2}/g, '').replace(/:$/, '').trim()
  if (!/^[\p{L}][\p{L}\p{N}&/,\- '’]{0,78}$/u.test(name) || /\s\d[\d,]*$/.test(name) || metricOf(name))
    return
  return { name, line: index + 1 }
}

// Recover an annual statement only when column count, period and unit agree.
// Keep every unparsed line searchable; a dash is not an explicit zero.
export function statement(
  lines: string[],
  header: number,
  context: Context,
  page?: number,
  layout?: Alignment,
) {
  const periods = layout?.periods ?? periodHeaders(lines[header].trim())
  if (!periods) return
  // PDF notes often wrap a scenario description across several lines
  // immediately before “as follows:”. Never certify those as issuer totals.
  if (!layout && /as follows:\s*$/i.test(lines[header - 1] || '')) {
    const preamble = lines
      .slice(Math.max(0, header - 5), header)
      .join(' ')
      .replace(/\s+/g, ' ')
    if (alternative.test(preamble) || /\b(?:unconsolidated|investees?|joint ventures?)\b/i.test(preamble))
      return
  }
  let scale = context.scale || dimensionless,
    scaleLine: number | undefined
  let segmentCaption = false
  if (layout) {
    const inherited = combineScale(scale, layout.scale)
    if (!inherited) return
    scale = inherited
    scaleLine = layout.units + 1
  }
  for (let i = layout ? -1 : header - 1; i >= Math.max(0, header - 5); i--) {
    const note = lines[i]
      .trim()
      .replace(/^\(/, '')
      .replace(/\)$/, '')
      .replace(/^unaudited(?:\s+|$)/i, '')
      .split(/,?\s+except\b/i)[0]
    if (!note) continue
    const marker = note.match(tableMarker)
    if (marker) {
      if (marker[1]) {
        const fx = scaleOf(marker[1])
        const resolved = fx && combineScale(scale, fx)
        if (!resolved) return
        scale = resolved
        scaleLine = i + 1
      }
      continue
    }
    // Results of equity-method investees and unconsolidated entities are
    // not issuer-level actuals, even with the same columns and denominations.
    if (
      /\b(?:(?:stock|share|equity)[ -]based compensation|depreciation (?:expense|and amortization)|investees?|unconsolidated (?:entities|subsidiaries|affiliates)|joint ventures?)\b/i.test(
        note,
      )
    )
      return
    const lead = note.match(/\(\s*(in (?:millions|thousands|billions))\s*\)\s*:?\s*$/i)
    if (lead && !alternative.test(note)) {
      const factor = scaleOf(lead[1])
      const combined = factor && combineScale(scale, factor)
      if (!combined) return
      scale = combined
      scaleLine = i + 1
      segmentCaption = /\b(?:segments?|divisions?|business units?|geographic)\b/i.test(note)
      break
    }
    if (/^(?:12|twelve) months ended$/i.test(note)) continue
    if (alternative.test(note) || /\b(?:months?|weeks?|quarters?|YTD)\b/i.test(note)) return
    if (/^(?:fiscal )?years? ended\b/i.test(note)) continue
    // A single shared date or the same date twice may separate the
    // years from both their duration and their unit. Neither starts a
    // new table. Keep scanning: the next line can also disqualify it.
    if (
      /^((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(?:0?[1-9]|[12]\d|3[01]),?)(?:\s+\1)?$/i.test(
        note,
      )
    )
      continue
    const named = denomination(note)
    if (!named && /^(?:in )?(?:millions|thousands|billions) of /i.test(note)) return
    const inherited = scaleOf(named || note)
    if (inherited && (inherited.power || /^[A-Z]{3}$/.test(inherited.unit))) {
      const compatible = combineScale(scale, inherited)
      if (!compatible) return
      scale = compatible
      scaleLine = i + 1
      continue
    }
    segmentCaption = /\b(?:segments?|divisions?|business units?)\b/i.test(note)
    break
  }
  // Some filings place the denomination after the years or in a
  // page-level footer. A currency glyph alone never cancels a magnitude.
  // Only a dedicated unit line is eligible, never prose mentioning money.
  const unitNotes = new Map<number, string>()
  const next = lines[header + 1]?.trim()
  const inline = next?.match(
    /^\(?((?:amounts? )?in (?:[A-Z]{3} |[€$£] )?(?:thousands|millions|billions))(?:,\s*except [^()]*)?\)?$/i,
  )
  if (inline) unitNotes.set(header + 1, inline[1])
  // Some PDF emitters place the page caption *after* the statement.
  // Bind a trailing unit only to the sole annual table, never to a
  // summary or to the previous page. The locator keeps the unit line.
  let footerTable = false
  if (page)
    for (let i = Math.max(0, lines.length - 5); i < lines.length; i++) {
      const note = lines[i]
        .trim()
        .match(
          /^(?:U\.?S\.?\s+)?dollar amounts in (thousands|millions|billions)(?:,?\s+except (?:for )?per share[^.]{0,72})?\.?(?:\s+\d+)?$/i,
        )
      if (note) unitNotes.set(i, 'USD ' + note[1])
      const caption = (lines[i - 1] || '').trim()
      if (
        !layout &&
        i > header + 2 &&
        /^consolidated statements? of (?:comprehensive income|cash flows|income|earnings|operations|profit or loss)$/i.test(
          caption,
        )
      ) {
        const unit = denomination(lines[i].trim())
        if (!unit && /\b(?:thousands|millions|billions)\b/i.test(lines[i])) return
        if (!unit || header > 4 || !periods.every((p) => p?.startsWith('FY'))) continue
        if (
          footerTable ||
          lines
            .slice(0, i - 1)
            .some((s, j) => j !== header && (periodHeaders(s.trim()) || tableMarker.test(s.trim())))
        )
          return
        if (lines.slice(0, header).some((s) => alternative.test(s))) return
        const symbols = lines[header + 1]?.trim().split(/\s+/) ?? []
        if (symbols[0] === '$' && (symbols.length !== periods.length || !symbols.every((x) => x === '$')))
          return
        footerTable = true
        unitNotes.set(i, unit)
      }
    }
  const namedNote = next && denomination(next.replace(/^\(unaudited;\s*/i, ''))
  if (namedNote) unitNotes.set(header + 1, namedNote)
  else if (next && /^\(?(?:unaudited;\s*)?(?:in )?(?:millions|thousands|billions) of /i.test(next)) return
  for (const [line, raw] of unitNotes) {
    const local = scaleOf(raw)
    const joined = local && combineScale(scale, local)
    if (!joined) return
    scale = joined
    scaleLine ??= line + 1
  }
  const rows = new Map<
      number,
      NonNullable<ReturnType<typeof rowFields>> & { metric: string; group?: Heading }
    >(),
    currencies = new Set<string>()
  const headings = new Map<string, string>()
  let group: Heading | undefined,
    currencyLine: number | undefined,
    repeated = false
  const totals = new Map<number, { row: NonNullable<ReturnType<typeof rowFields>>; heading: number }>()
  const location = (page ? 'Page ' + page + ' · ' : '') + 'Line '
  for (let i = header + 1; i < Math.min(lines.length, header + 101); i++) {
    const line = lines[i].trim()
    if (!line && i > header + 1 && !lines[i - 1].trim()) break
    if (
      tableMarker.test(line) ||
      /^(?:notes?:\s*$|the following table\b)/i.test(line) ||
      periodHeaders(line) ||
      (line.length > 110 && /[.!?:]$/.test(line)) ||
      /^(?:[a-z]+(?:\s+[a-z]+){0,3}:\s+\S|(?:fiscal\s+)?(?:years?|months?)\s+ended\b)/i.test(line)
    )
      break
    if (layout && /^revenues?:?$/i.test(line) && !layout.percentChanges) {
      const result = subtotal(lines, i, periods.length)
      if (result) totals.set(result.line, { row: result.row, heading: i })
    }
    // Explicit foreign codes also matter on unrecognized component rows:
    // "Service fees EUR 15 9" cannot be part of a USD subtotal.
    if ((layout || footerTable) && scale.unit) {
      for (const token of line.matchAll(/\b([A-Z]{3}|(?:US|CA|C|A)\$)\s*(?=\d)/g)) {
        const explicit = currencyOf(token[1])
        if (explicit && explicit !== scale.unit) return
      }
    }
    // A labelled note column can carry several indices, e.g. 3,11.
    // Delete it only before a currency glyph and require the remaining
    // columns to align. Keep the printed line intact in the evidence.
    const hasNotes = layout && /^\s*notes?\s+\d{4}\b/i.test(lines[header])
    const body = hasNotes
      ? line.replace(/^([^0-9$€£]+?)\s+\d{1,2}(?:,\d{1,2}){0,3}\s+(?=[$€£])/, '$1 ')
      : line
    const row = totals.get(i)?.row ?? (layout || footerTable ? statementRow(body) : rowFields(line))
    if (!row || row.cells.length !== periods.length || row.cells.every((c) => !c)) {
      if (line && !/^[\s|:-]+$/.test(line)) {
        const label = heading(row?.cells.every((c) => !c) ? delimited(line)[0] : line, i)
        if (label) group = label
      }
      continue
    }
    if (
      layout?.percentChanges &&
      row.cells.some((cell, k) => !periods[k] && !/^(?:\(?-?[\d,.]+\)?|[–—-])%$/.test(cell))
    )
      continue
    if (layout) {
      if (
        !layout.percentChanges &&
        /^earnings$/i.test(row.label) &&
        /\bstatements? of earnings\b/i.test(lines[layout.start]) &&
        i > header + 2 &&
        tiesAfterTax(lines, i, row.cells)
      )
        row.metric = 'Net income'
      // A single operations line bounded by a revenue heading and the next
      // expense section is an issuer total. Never pick one line of a segment list.
      if (
        /^revenues? from (?:[\p{L}-]+ ){0,2}operations$/iu.test(row.label) &&
        !alternative.test(row.label) &&
        !/\b(?:continuing|discontinued|domestic|foreign|partial|other|segment|joint|affiliate)\b/i.test(
          row.label,
        ) &&
        /^revenues?:?$/i.test(lines[i - 1]?.trim()) &&
        /^(?:costs?|expenses?)\b/i.test(lines[i + 1]?.trim()) &&
        !/[\d$]/.test(lines[i + 1])
      )
        row.metric = 'Revenue'
      if (
        /^net (?:income|earnings|profit) for the year$/i.test(row.label) &&
        periods.every((p) => p?.startsWith('FY'))
      )
        row.metric = 'Net income'
    }
    // On an explicitly CAD-denominated statement an unqualified '$' is
    // local, not USD. Explicit US$ remains incompatible; preserve the quote.
    if (scale.unit === 'CAD')
      row.cells = row.cells.map((c) => c.replace(/^([-+(]?)\$/, (_, prefix) => prefix + 'C$'))
    if (
      page &&
      context.mixedScale &&
      !layout &&
      !scale.power &&
      !row.scale.power &&
      row.cells.some((c) => /^[-+(]?[$€£]/.test(c))
    )
      return
    if (context.localDollar && !scale.unit && row.cells.some((c) => /^[-+(]?\$/.test(c))) return
    // A statement may show currency only on its first or final line (e.g.
    // "Balance, beginning of period"). Require full row/column alignment.
    const cells = row.cells.map((cell) => quantity(cell, dimensionless, true))
    if (
      cells.every(
        (cell, k) => !periods[k] || typeof cell.value === 'number' || /^[–—-]$/.test(row.cells[k]),
      )
    ) {
      for (const [k, { unit }] of cells.entries()) {
        if (!periods[k]) continue
        if (unit && /^[A-Z]{3}$/.test(unit)) {
          currencies.add(unit)
          if (!scale.unit) currencyLine ??= i + 1
        }
      }
    }
    if (layout && context.entity && !row.metric) {
      const beneficiary = row.label.match(/^net (?:earnings|income) attributable to (.{1,80})$/i)?.[1]
      if (beneficiary && entityOf(beneficiary)?.toLowerCase() === context.entity.toLowerCase())
        // A separate consolidated line takes precedence over an allocation
        // to the parent. Never merge the two accounting bases.
        row.metric = 'Net income attributable to parent'
    }
    if (!row.metric) continue
    // Grouped statements repeat a metric under different segment headings.
    // A repeated observation *without* distinct headings remains a potential
    // conflict; never resolve disagreement by choosing the largest value.
    if (group) {
      const previous = headings.get(row.metric)
      if (previous && previous !== group.name) repeated = true
      headings.set(row.metric, group.name)
    }
    rows.set(i, { ...row, metric: row.metric, group })
  }
  if (currencies.size > 1) return
  if (currencies.size === 1) {
    const compatible = combineScale(scale, { unit: [...currencies][0], power: 0 })
    if (!compatible) return
    scale = compatible
  }
  const hasConsolidated = Array.from(rows.values()).some((row) => row.metric === 'Net income')
  const results = new Map<number, Entry[]>()
  for (const [line, row] of rows) {
    const scoped = segmentCaption || repeated
    if ((scoped && !row.group) || (row.group && alternative.test(row.group.name))) continue
    const metric = scopedMetric(
      !hasConsolidated && row.metric === 'Net income attributable to parent' ? 'Net income' : row.metric,
      scoped ? row.group?.name : undefined,
    )
    const effective = combineScale(row.scale, scale)
    if (!effective) continue
    const entries: Entry[] = []
    for (let k = 0; k < periods.length; k++) {
      const period = periods[k]
      if (!period) continue
      const cell = row.cells[k]
      if (!cell || /^(?:[–—-]|n\/a)$/i.test(cell)) continue
      const amount = quantity(cell, effective, true)
      if (!isLevel(row.metric, amount)) {
        entries.length = 0
        break
      }
      const locator =
        location +
        (line + 1) +
        ' · ' +
        period +
        ' (header ' +
        (layout ? layout.start + 1 + '–' + (header + 1) : header + 1) +
        (scaleLine ? ', units ' + scaleLine : '') +
        (layout?.basis ? ', fiscal basis ' + layout.basis : '') +
        (totals.has(line) ? ', subtotal rows ' + (totals.get(line)!.heading + 1) + '–' + line : '') +
        (scoped && row.group ? ', scope ' + row.group.line + ': ' + row.group.name : '') +
        ')' +
        (currencyLine && !row.scale.unit && !quantity(cell, dimensionless, true).unit
          ? ' · currency line ' + currencyLine
          : '')
      entries.push(
        observation(metric, { entity: context.entity, period }, amount, lines[line].trim(), locator),
      )
    }
    if (entries.length) results.set(line, entries)
  }
  return results
}
