// PDF text layers often split a table's dates over several lines. Do not
// reorder the text or change locators. Recognize only bounded statement
// captions with fully aligned periods. All other text remains searchable.
import { scaleOf } from './measure.ts'
import type { Context } from './measure.ts'
const caption =
  /\bconsolidated statements? of (?:operations|income|earnings|profit(?: and loss)?)(?:\s*\(unaudited\))?\s*$/i
const alternate =
  /\b(?:pro[ -]?forma|forecast|adjusted|estimate|guidance|illustrative|hypothetical|non[ -]?gaap|projection|as if)\b/i
const fiscal = /\b(?:(?:fiscal )?years?|(?:12|twelve) months|5[23] weeks) ended\b/i
const qtr = /\b(?:3|three) months ended\b/i
const duration = /\b(six|nine|6|9) months ended\b/i
const year = /\b(?:19|20|21)\d\d\b/g
export type Alignment = {
  start: number
  end: number
  periods: (string | null)[]
  percentChanges?: boolean
  basis?: number
  units: number
  scale: NonNullable<Context['scale']>
}
// A retail 52/53-week year may close in January or February of the
// following calendar year. Do not guess an FY from a month. Require a
// dated reporting statement and the prior comparison in the same release.
function fiscalBasis(lines: string[], start: number, year: number) {
  const years = new Map<number, number>()
  const prior = new Set<number>()
  for (let i = Math.max(0, start - 200); i < start; i++) {
    const line = lines[i]
    if (alternate.test(line)) continue
    const release = line.match(
      /\b(?:reports?|reported|announces?|announced)\s+(?:its\s+)?(?:fourth quarter|Q4)\s+(?:and|&)\s+(?:full year\s+)?fiscal(?: year)?\s+(\d{4})\s+(?:results|earnings)\b/i,
    )
    if (release) years.set(+release[1], i + 1)
    for (const match of line.matchAll(/\b(?:fourth quarter|Q4) of fiscal(?: year)?\s+(\d{4})\b/gi))
      prior.add(+match[1])
  }
  if (years.size !== 1) return
  const [fiscalYear, basis] = [...years][0]
  if (
    (fiscalYear === year || fiscalYear === year - 1) &&
    prior.has(fiscalYear) &&
    prior.has(fiscalYear - 1)
  )
    return { fiscalYear, basis }
}
// Infer the previous quarter only if the two annual dates and their Q4
// counterparts are identical, and the middle column ends exactly one
// conventional quarter earlier. Do not guess from a month name alone.
function comparisonColumns(header: string, years: string[]) {
  const stops = ['march 31', 'june 30', 'september 30', 'december 31']
  const dates = Array.from(
    header.toLowerCase().matchAll(/\b(march 31|june 30|september 30|december 31),?\s+(\d{4})\b/g),
  )
  if (dates.length !== 5 || years.length !== 5) return
  const [end, prior, yearAgo, annual, last] = dates.map(([, d, y]) => Number(y) * 4 + stops.indexOf(d))
  if (end !== annual || yearAgo !== last || annual - last !== 4 || end - prior !== 1) return
  const fy = 'FY' + years[3],
    previous = 'FY' + years[4]
  return ['Q4 ' + fy, 'Q3 ' + fy, 'Q4 ' + previous, fy, previous]
}

export function alignment(lines: string[], start: number): Alignment | undefined {
  if (
    !caption.test(lines[start].trim()) ||
    alternate.test(lines.slice(Math.max(0, start - 1), start + 1).join(' '))
  )
    return
  // A table of contents and free prose are not headings.
  let h = '',
    scale,
    units = -1
  for (let i = start + 1; i < Math.min(lines.length, start + 14); i++) {
    const row = lines[i].replace(/\s+/g, ' ').trim()
    if (!row) continue
    if (row.length > 150 || alternate.test(row) || caption.test(row)) return
    const unit = row.match(
      /\b(?:(?:amounts?|dollars?) )?in (?:[A-Z]{3} |[€$£] )?(?:millions|thousands|billions)\b/i,
    )
    if (unit) {
      scale = scaleOf(unit[0])
      units = i
    }
    h += ' ' + row
    if (!scale) continue
    const years = h.match(year) || []
    const following =
      lines
        .slice(i + 1, i + 4)
        .find((l) => l.trim())
        ?.trim() || ''
    // Finish the last split date before looking for a row such as "Net revenue:".
    if (
      years.length < 2 ||
      /[,]$/.test(row) ||
      /^(?:\d{4}\b|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d)/i.test(following)
    )
      continue
    const sequential = (ys: string[]) =>
      ys.length > 1 && ys.length <= 5 && ys.slice(1).every((y, n) => Number(ys[n]) - Number(y) === 1)
    // Explicit repeated column groups: Q4, % delta, full year, % delta.
    // Matching the complete caption prevents Q4 columns becoming annual.
    if (
      years.length === 4 &&
      sequential(years.slice(0, 2)) &&
      years[0] === years[2] &&
      years[1] === years[3] &&
      /\bfourth quarter percent year ended percent \d{4} \d{4} change \d{4} \d{4} change$/i.test(h)
    ) {
      const [fy, prior] = years.map((y) => 'FY' + y)
      return {
        start,
        end: i,
        units,
        scale,
        percentChanges: true,
        periods: ['Q4 ' + fy, 'Q4 ' + prior, null, fy, prior, null],
      }
    }
    if (/\b(?:3|three) months ended (?:12|twelve) months ended\b/i.test(h) && !duration.test(h)) {
      const periods = comparisonColumns(h, years)
      if (periods) return { start, end: i, units, scale, periods }
    }
    if (fiscal.test(h) && !qtr.test(h) && !duration.test(h) && sequential(years))
      return { start, end: i, units, scale, periods: years.map((y) => 'FY' + y) }
    // Same two quarter end dates twice, first on their own then YTD.
    // Do not certify a quarter from a month alone or mix YTD and quarterly totals.
    const months = h.match(duration)
    // Q4 may be adjacent to full-year values. Require the same end
    // date, not just "December" or identical years, in both groups.
    if (
      qtr.test(h) &&
      fiscal.test(h) &&
      !months &&
      h.search(qtr) < h.search(fiscal) &&
      years.length === 4 &&
      sequential(years.slice(0, 2)) &&
      years[0] === years[2] &&
      years[1] === years[3]
    ) {
      const ends =
        h
          .toLowerCase()
          .match(
            /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(?:[0-2]?[0-9]|3[01])\b/g,
          ) || []
      if (
        ends.length === 4 &&
        ends[0] === ends[2] &&
        ends[1] === ends[3] &&
        ends.every((s) => /^(?:jan|feb)/.test(s))
      ) {
        const basis = fiscalBasis(lines, start, +years[0])
        if (!basis) return
        const { fiscalYear: y } = basis
        const dates = ['Q4 FY' + y, 'Q4 FY' + (y - 1), 'FY' + y, 'FY' + (y - 1)]
        const changes = h.match(/%\s*change/gi)?.length || 0
        if (changes === 2 && /\d{4}\s+%\s*change\s+[a-z]/i.test(h) && /\d{4}\s+%\s*change\s*$/i.test(h))
          return {
            start,
            end: i,
            units,
            scale,
            basis: basis.basis,
            periods: [...dates.slice(0, 2), null, ...dates.slice(2), null],
          }
        if (!changes) return { start, end: i, units, scale, basis: basis.basis, periods: dates }
        return
      }
      if ((ends.length === 2 || ends.length === 4) && new Set(ends).size === 1)
        return {
          start,
          end: i,
          units,
          scale,
          periods: years.map((y, j) => (j < 2 ? 'Q4 ' : '') + 'FY' + y),
        }
      return
    }
    if (
      qtr.test(h) &&
      months &&
      !fiscal.test(h) &&
      h.search(qtr) < h.search(duration) &&
      years.length === 4 &&
      sequential(years.slice(0, 2)) &&
      years[0] === years[2] &&
      years[1] === years[3]
    ) {
      const quarter = /^(?:6|six)$/i.test(months[1]) ? 'Q2' : 'Q3'
      return {
        start,
        end: i,
        units,
        scale,
        periods: years.map((y, j) => (j < 2 ? quarter + ' FY' + y : null)),
      }
    }
    return
  }
}
