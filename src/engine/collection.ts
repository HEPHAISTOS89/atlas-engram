import { asSource, limits, parseText, type SourceHints } from './ingest.ts'
import type { Source } from './model.ts'

// Deterministic collection-local IDs. When appending to an existing project,
// assign fresh IDs at the persistence boundary, not in this parser.
export function parseCollection(text: string): Source[] {
  if (new TextEncoder().encode(text).length > limits.bytes) throw Error('Collection exceeds 12 MiB.')
  const input = JSON.parse(text.replace(/^\uFEFF/, '')) as { sources?: unknown } | null
  if (!Array.isArray(input?.sources) || !input.sources.length || input.sources.length > 200)
    throw Error('Expected 1–200 records in sources[].')
  let count = 0
  // Validate every row before considering it a duplicate. Changes to custody,
  // version dates, units or origin make a different piece of evidence.
  const unique = new Map<string, Source>()
  input.sources.forEach((item, i) => {
    try {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('Expected a source object.')
      const row = item as Record<string, unknown>
      const { title, known, valid, text, owners = [], format = 'Text', url, until = '' } = row
      if (
        typeof title !== 'string' ||
        !title.trim() ||
        typeof known !== 'string' ||
        typeof valid !== 'string' ||
        typeof text !== 'string' ||
        typeof until !== 'string'
      )
        throw Error('Provide title, text, valid and known as strings.')
      if (
        !Array.isArray(owners) ||
        !owners.every((o) => typeof o === 'string' && o.trim() && !o.includes(',')) ||
        owners.join(',').length > 240
      )
        throw Error('Provide owners as short names without commas.')
      if (format !== 'Text' && format !== 'CSV' && format !== 'Markdown' && format !== 'PDF')
        throw Error('Expected Text, CSV, PDF (form-feed-separated text layer) or Markdown.')
      if (row.replaces !== undefined)
        throw Error('Import replacements separately to bind them to a local source.')
      const hints: SourceHints = {}
      for (const k of ['entity', 'period', 'unit'] as const) {
        const v = row[k]
        if (v === undefined) continue
        if (typeof v !== 'string') throw Error(k + ' must be a string.')
        hints[k] = v
      }
      const d = asSource(
        parseText(text, format, title, hints),
        { title, valid, known, owners: owners.join(','), until, replaces: '' },
        'd:collection-' + (i + 1),
      )
      if (url !== undefined) {
        if (typeof url !== 'string' || url.length > 2048 || !/^https:\/\//i.test(url))
          throw Error('Only HTTPS links are allowed.')
        const link = new URL(url)
        if (link.username || link.password || link.protocol !== 'https:')
          throw Error('Expected a public HTTPS URL without credentials.')
        d.url = link.href
      }
      const identity = JSON.stringify([
        d.title,
        d.text,
        d.owners,
        d.known,
        d.valid,
        d.until,
        d.url,
        d.format,
        d.note,
      ])
      if (unique.has(identity)) return
      unique.set(identity, d)
      count += d.entries.length
      if (count > limits.projectEntries) throw Error('Collection exceeds 24,000 entries.')
    } catch (err) {
      throw Error('Source ' + (i + 1) + ': ' + (err instanceof Error ? err.message : 'Invalid record.'))
    }
  })
  return [...unique.values()]
}
