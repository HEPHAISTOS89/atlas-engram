import { clip, today, uid, unique, validDate } from './model.ts'
import type { Entry, Source } from './model.ts'

import { alignment } from './intake/statements.ts'
import { claim, field } from './intake/language.ts'
import { csv, statement } from './intake/tables.ts'
import { entityOf, periodOf, scaleOf, type Context } from './intake/measure.ts'

export const limits = {
  bytes: 12 * 1024 * 1024,
  characters: 1_200_000,
  entries: 6000,
  pages: 200,
  projectEntries: 24000,
}
type Format = 'Text' | 'PDF' | 'CSV' | 'Markdown'
export type Material = { format: Format; text: string; name: string; entries: Entry[]; hintNote?: string }
export type Metadata = {
  title: string
  owners: string
  valid: string
  known: string
  until: string
  replaces: string
}
export const emptyMetadata = (): Metadata => ({
  title: '',
  owners: '',
  valid: today(),
  known: today(),
  until: '',
  replaces: '',
})

// Hints describe the document, not inferred answers. A filing's publication
// date is not necessarily the fiscal period that a particular entry describes.
export type SourceHints = { entity?: string; period?: string; unit?: string }
function fromHints(hints: SourceHints): Context {
  const context: Context = {}
  if (hints.entity !== undefined) {
    if (typeof hints.entity !== 'string' || !(context.entity = entityOf(hints.entity)))
      throw Error('Provide an explicit company name of 1–86 characters.')
  }
  if (hints.period !== undefined) {
    if (typeof hints.period !== 'string' || !(context.period = periodOf(hints.period)))
      throw Error('Use a single year or quarter (e.g. FY2024, Q1 FY2024).')
  }
  if (hints.unit !== undefined) {
    if (
      typeof hints.unit !== 'string' ||
      !hints.unit.trim() ||
      hints.unit.length > 32 ||
      !(context.scale = scaleOf(hints.unit))
    )
      throw Error('Use a short unit or scale (e.g. USD millions).')
  }
  return context
}
function header(text: string, ctx: Context) {
  const found = text.match(
    /^(?:#{1,4}\s*)?(company|entity|issuer|fiscal year|period|units)\s*:\s*(.{1,96})$/i,
  )
  if (!found) return
  const [, name, description] = found
  switch (name.toLowerCase()) {
    case 'period':
    case 'fiscal year':
      ctx.period = periodOf(description)
      break
    case 'units':
      ctx.scale = scaleOf(description)
      break
    default:
      ctx.entity = entityOf(description)
  }
  return true
}

function lines(text: string, context: Context, push: (e: Entry) => void, page?: number) {
  const rows = text.split('\n')
  const tableRows = new Map<number, Entry[]>()
  const ctx = { ...context }
  let lastHeading = -1
  let discussingSegments = false
  rows.forEach((raw, i) => {
    const quote = raw.trim()
    if (!quote) return
    const locator = (page ? 'Page ' + page + ' · ' : '') + 'Line ' + (i + 1)
    const table = tableRows.get(i)
    if (table) {
      table.forEach(push)
      return
    }
    function passage(value: string) {
      // Keep unparsed, conditional, or ambiguous statements searchable. No
      // derived claim should be created from an arbitrary chunk boundary.
      const chunks = value.match(/[\s\S]{1,560}(?:\s|$)|[\s\S]{1,560}/gu) || []
      for (const chunk of chunks) {
        const clean = chunk.trim()
        if (clean)
          push({
            label: clip(clean, 62),
            value: clean,
            quote: clean,
            locator,
            prose: true,
            entity: ctx.entity,
            period: ctx.period,
          })
      }
    }
    const layout = quote.length < 180 ? alignment(rows, i) : undefined
    if (layout) {
      const matrix = statement(rows, layout.end, ctx, page, layout)
      if (matrix?.size) {
        for (const [line, entries] of matrix) tableRows.set(line, entries)
        lastHeading = layout.end
      }
    }
    if (i <= lastHeading) return passage(quote)
    if (header(quote, ctx)) {
      discussingSegments = false
      return passage(quote)
    }
    // Transcripts frequently introduce a business line in one sentence
    // followed by an otherwise unqualified "Revenue was ...". Keep these
    // as passages, not issuer-wide claims. Structured tables have separate
    // scope detection below.
    if (
      /^(?:table\s+\d+(?: · iXBRL [A-Z]{3} (?:millions|thousands|billions))?$|.{0,35}\b(?:total company|company[- ]wide|consolidated) results\b)/i.test(
        quote,
      )
    )
      discussingSegments = false
    if (/^.{0,50}\b(?:segment results|segment guidance|business unit results)\b/i.test(quote))
      discussingSegments = true
    if (quote.length < 380 && /\d{4}.*\d{4}/.test(quote)) {
      const matrix = statement(rows, i, ctx, page)
      if (matrix?.size) {
        for (const [line, entries] of matrix) tableRows.set(line, entries)
        return passage(quote)
      }
    }
    if (quote.length > 4096) return passage(quote)
    // A hard wrap does not remove a qualifier, e.g. “Excluding the
    // acquired business from March 1,\n2028, revenue was ...”. Do not
    // promote that continuation to a consolidated measurement.
    if (page && i > 0 && /^(?:\d{4}\b|[a-z])/.test(quote)) {
      const prefix = rows
        .slice(Math.max(0, i - 2), i)
        .join(' ')
        .slice(-512)
      if (/\b(?:excluding|adjusted for|on a pro forma basis)\b[^.!?]*$/i.test(prefix)) return passage(quote)
    }
    // Do not default unqualified '$' in mixed-currency prose to USD.
    // Only a separately aligned, explicitly denominated table can settle it.
    if (ctx.localDollar && /(^|[^a-z])\$/i.test(quote)) return passage(quote)
    if (discussingSegments || /^(?:(?:now|next)[, ]+(?:to|the) |.{0,60}\bsegment[.:])/i.test(quote))
      return passage(quote)
    // Prefer a complete typed field before splitting text at punctuation.
    const labeled = field(quote, locator, ctx)
    if (labeled && typeof labeled.value === 'number' && /[:=\t]/.test(quote)) return push(labeled)
    const sentences = quote.split(/(?<=[.!?])(?<!\b[A-Z]\.[A-Z]\.)\s+(?=[A-Z])/)
    const parsed = sentences.map((s) => claim(s, locator, ctx))
    if (parsed.some((group) => group.length)) {
      parsed.forEach((items, index) => {
        if (items.length) items.forEach(push)
        else passage(sentences[index])
      })
      return
    }
    if (labeled && sentences.length === 1) return push(labeled)
    passage(quote)
  })
}

export function parseText(
  input: string,
  format: Format = 'Text',
  name = 'Pasted note',
  hints: SourceHints = {},
): Material {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!text.trim()) throw Error('Add text or choose a readable file.')
  if (text.length > limits.characters)
    throw Error('Over 1.2 million characters. Import a smaller selection.')
  if (text.includes('\u0000')) throw Error('This file is not UTF-8 text.')
  const entries: Entry[] = []
  const context = fromHints(hints)
  function push(entry: Entry) {
    if (entries.length >= limits.entries)
      throw Error('More than 6,000 entries. Split this document into smaller sources.')
    entries.push(entry)
  }
  if (format === 'CSV') csv(text, context, push)
  else if (format === 'PDF') {
    // Explicit currency-and-magnitude headings in reports make a bare
    // summary ambiguous. Decline it; never borrow an exponent. Page-local
    // trailing footers ("Dollar amounts in millions ...") stay page-local.
    context.mixedScale =
      /(?:^|[\n\f])[ \t]*\(?\s*(?:(?:in )?(?:billions|millions|thousands) of (?:U\.?S\.?|Canadian|United States) dollars\b|in (?:[A-Z]{3}|[$€£]) (?:billions|millions|thousands)\b)/i.test(
        text,
      )
    context.localDollar =
      /\b(?:amounts? (?:are )?(?:expressed )?in|(?:thousands|millions|billions) of)\s+(?:Canadian|Australian|New Zealand) dollars\b/i.test(
        text,
      )
    const pages = text.split('\f')
    if (pages.length > limits.pages)
      throw Error('PDF exceeds ' + limits.pages + ' pages. Import an excerpt.')
    pages.forEach((page, i) => {
      if (pages.length <= 125) return lines(page, context, push, i + 1)
      // Longer reports often line-wrap every sentence. Pack only adjacent
      // *verbatim* prose from the same page. No table, assertion, field,
      // chunk fragment or page boundary may be joined to another entry.
      const rows = page.split('\n')
      let prev: Entry | undefined,
        first = 0,
        last = 0
      lines(
        page,
        context,
        (entry) => {
          const at = entry.prose ? Number(entry.locator.match(/Line (\d+)$/)?.[1]) : 0
          const exact = !!at && rows[at - 1] === entry.quote
          if (
            exact &&
            prev &&
            last + 1 === at &&
            entry.entity === prev.entity &&
            entry.period === prev.period &&
            prev.quote.length + 1 + entry.quote.length <= 560
          ) {
            prev.quote += '\n' + entry.quote
            prev.value = prev.quote
            prev.locator = 'Page ' + (i + 1) + ' · Line ' + first + '–' + at
            last = at
            return
          }
          push(entry)
          prev = exact ? entry : undefined
          first = last = at
        },
        i + 1,
      )
    })
  } else lines(text, context, push)
  if (!entries.length) throw Error('No extractable text or non-empty values were found.')
  const inputHints = Object.entries(hints)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => k + ': ' + v)
  return {
    name,
    format,
    text,
    entries,
    ...(inputHints.length ? { hintNote: 'Supplied metadata: ' + inputHints.join(' · ') + '.' } : {}),
  }
}

export function asSource(material: Material, meta: Metadata, id = 'd:' + uid()): Source {
  const title = meta.title.trim() || material.name
  if (!title || title.length > 120) throw Error('Use a title of 1–120 characters.')
  const { valid, known, until, replaces } = meta
  if (!validDate(valid) || !validDate(known) || (until && !validDate(until)))
    throw Error('Check both dates.')
  if (until && until <= valid) throw Error('Expiry must be after the effective date.')
  const owners = unique(
    meta.owners
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
  return {
    id,
    origin: 'Imported',
    title,
    owners,
    valid,
    known,
    until,
    replaces,
    entries: material.entries,
    text: material.text,
    format: material.format,
    note:
      (material.hintNote ? material.hintNote + ' ' : '') +
      (material.format === 'CSV'
        ? 'Citations show original records or cells. Consult the header for years and units.'
        : material.format === 'PDF'
          ? 'Extracted text only. Line breaks and reading order may differ from the PDF.'
          : 'Parsed locally. Check ambiguous wording against the source.'),
  }
}
export function inferFormat(name: string): Format {
  const ext = name.toLowerCase().split('.').pop()
  if (ext === 'pdf') return 'PDF'
  if (ext === 'csv' || ext === 'tsv') return 'CSV'
  if (ext === 'md') return 'Markdown'
  if (ext === 'txt') return 'Text'
  throw Error('Use .txt, .md, .csv, .tsv or a text-based .pdf.')
}
