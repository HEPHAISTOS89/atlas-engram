import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readResearch, ask } from '../mcp/client.ts'
import { key, cleared, type Project } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { loadSources } from './filings.ts'
import { expected, hurdle, simple, bank, rank, missing, conflict } from './canada-reference.ts'
import { fingerprint } from './transfer.ts'
type Issuer = (typeof expected)[number]
type Text = {
  entity: string
  title: string
  known: string
  valid: string
  url: string
  format: string
  text: string
}
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
export async function openPacket(sources: unknown[]) {
  // An independent stdio server serves immutable pages in a private temp directory.
  const dir = mkdtempSync(join(tmpdir(), 'atlas-ca-'))
  try {
    const path = join(dir, 'case.atlas.json')
    writeFileSync(path, JSON.stringify({ sources }), { flag: 'wx', mode: 0o600 })
    return await readResearch(path)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
// This only partitions a text layer. It supplies no page hints, row hints,
// unit hints or report-specific exclusions; the tags preserve original offsets.
async function chunks(bytes: Uint8Array, issuer: Issuer) {
  const { entity, title, known, valid, url } = issuer
  const pdf = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    verbosity: 0,
  })
  try {
    const book = await pdf.promise
    assert.equal(book.numPages, issuer.pages)
    const parts: Text[] = []
    for (let i = 1; i <= book.numPages; i += 75) {
      const last = Math.min(book.numPages, i + 74)
      const pages: string[] = []
      for (let k = i; k <= last; k++) {
        const page = await book.getPage(k)
        let body = ''
        for (const obj of (await page.getTextContent()).items)
          if ('str' in obj) body += obj.str + (obj.hasEOL ? '\n' : '')
        pages.push(body.replaceAll('\f', '\n'))
        page.cleanup()
      }
      parts.push({
        entity,
        title: title + ' · pp. ' + i + '–' + last,
        known,
        valid,
        url: url + '#page=' + i,
        format: 'PDF',
        text: pages.join('\f'),
      })
    }
    return parts
  } finally {
    await pdf.destroy()
  }
}
async function raw(dir: string) {
  const sources: Text[] = []
  const reports = []
  for (const issuer of expected) {
    const { entity, sha: hash, pages, title, name, known, url, valid } = issuer
    const bytes = readFileSync(join(dir, name))
    assert.equal(sha(bytes), hash, name + ' bytes differ from the reference release')
    let supplied: Text[], refusal: string | undefined
    try {
      supplied = await loadSources(dir, [{ entity, title, file: name, known, url, valid }])
    } catch (e) {
      if (!(e instanceof Error) || !e.message.includes('exceeds 125 pages')) throw e
      refusal = e.message
      supplied = await chunks(bytes, issuer)
    }
    assert.equal(
      supplied.reduce((n, s) => n + s.text.split('\f').length, 0),
      pages,
    )
    reports.push({ name, sha256: hash, pages, refusal, parts: supplied.length })
    sources.push(...supplied)
  }
  return { reports, sources }
}
export function cells(project: Project, targets: Issuer[]) {
  const frame = evaluate(project)
  return targets.flatMap(({ entity, net, revenue, currency, page, url, divisor }) =>
    [revenue, net].flatMap((values, m) =>
      values.map((target, y) => {
        const label = entity + ' · ' + (m ? 'Net income' : 'Revenue') + ' FY' + (2024 + y)
        const n = frame.nodes.get(key(label))
        const refs = (n?.refs ?? []).map((ref) => {
          const source = frame.byId.get(ref.doc)!
          const { locator, quote } = source.entries[ref.index]
          const [_, p, l] = locator.match(/Page (\d+) · Line (\d+)/) ?? []
          const isCSV = source.format === 'CSV'
          const originalPage = Number(source.url?.split('#page=')[1] ?? 1) + (isCSV ? 0 : Number(p) - 1)
          const year = String(2024 + y)
          const amount = (target / divisor).toString()
          const fromURL = source.url?.split('#')[0] === url
          // Verify the exact source row and a complete numeric token. For a
          // CSV, also verify the column index independent of the parsed value.
          const [head, ...data] = isCSV ? source.text.split('\n') : []
          const column = head?.split(',').indexOf(year)
          const literal = isCSV
            ? data[m] === quote &&
              quote.split(',')[column] === amount &&
              locator === 'Record ' + (m + 2) + ' · ' + year + ' · Line ' + (m + 2)
            : !!p &&
              locator.includes(' · FY' + year + ' ') &&
              source.text.split('\f')[Number(p) - 1]?.split('\n')[Number(l) - 1]?.trim() === quote &&
              !!quote
                .replaceAll(',', '')
                .match(/\d+(?:\.\d+)?/g)
                ?.includes(amount)
          return { originalPage, locator, literal, fromURL }
        })
        const wrong = n?.status === 'Reported' && (n.value !== target || n.unit !== currency)
        const supported =
          n?.status === 'Reported' &&
          !wrong &&
          refs.some((r) => r.fromURL && r.originalPage === page && r.literal)
        return {
          label,
          target,
          currency,
          page,
          status: n?.status ?? 'Absent',
          actual: n?.value,
          unit: n?.unit,
          refs,
          wrong,
          supported,
        }
      }),
    ),
  )
}
const summarize = (check: ReturnType<typeof cells>) => ({
  targets: check.length,
  supported: check.filter((r) => r.supported).length,
  wrongReported: check.filter((r) => r.wrong).length,
  rows: check,
})
function inspect(data: Awaited<ReturnType<typeof readResearch>>, targets: Issuer[]) {
  const { revision, pages, project } = data
  const qs = targets.length === 1 ? [bank] : [hurdle, simple, rank, missing]
  return {
    revision,
    pages,
    sources: project.docs.length,
    entries: project.docs.reduce((n, d) => n + d.entries.length, 0),
    ...summarize(cells(project, targets)),
    queries: qs.map((question) => {
      const { status, answer, citations, statements } = ask(project, question)
      return {
        question,
        status,
        answer,
        citations: citations.map((c) => ({ label: c.label, locator: c.locator })),
        series: statements?.flatMap((s) => s.series ?? []),
      }
    }),
  }
}
type Reading = ReturnType<typeof inspect>

// No real alternative filing is alleged. The injected value is intentionally
// false and never placed in the importable packet.
const contradiction = {
  title: 'Synthetic contradiction · not an issuer filing',
  entity: 'Agnico Eagle',
  valid: '2025-12-31',
  known: '2026-07-01',
  format: 'CSV',
  unit: 'USD thousands',
  text: 'Metric,2025\nNet income,3800123',
}

export async function challenge(sources: unknown[], archiveSize = 0) {
  const distractors = Array.from({ length: archiveSize }, (_, i) => ({
    title: 'Synthetic archive ' + (i + 1),
    valid: '2025-12-31',
    known: '2026-02-01',
    format: 'Text',
    text: Array.from(
      { length: 1000 },
      (_, j) =>
        'Archive ' +
        (i + 1) +
        '/' +
        (j + 1) +
        ' · net income and revenue growth in 2024 and 2025; no amount disclosed.',
    ).join('\n'),
  }))
  const { project, revision, pages } = await openPacket([...sources, ...distractors, contradiction])
  const id = project.docs.find((d) => d.title === contradiction.title)!.id
  const cutoff = { ...cleared(), known: '2026-06-30' }
  const growth = ask(project, hurdle, cutoff)
  const scopes: [string, ReturnType<typeof cleared>][] = [
    ['before report', { ...cleared(), known: '2026-02-28' }],
    ['before contradiction', cutoff],
    ['with contradiction', cleared()],
    ['exclude contradiction', { ...cleared(), excluded: [id] }],
  ]
  return {
    pages,
    revision,
    sources: project.docs.length,
    syntheticPassages: project.docs
      .filter((d) => d.title.startsWith('Synthetic archive'))
      .reduce((n, d) => n + d.entries.length, 0),
    growth: {
      status: growth.status,
      answer: growth.answer,
      labels: growth.citations.map((c) => c.label),
      onlyPrimary: growth.citations.every(
        (c) => c.known <= cutoff.known && expected.some((e) => e.url === c.url?.split('#')[0]),
      ),
    },
    question: conflict,
    scopes: scopes.map(([name, scope]) => {
      const { status, citations } = ask(project, conflict, scope)
      return {
        name,
        status,
        citations: citations.map(({ title, value, unit, known, locator }) => ({
          title,
          value,
          unit,
          known,
          locator,
        })),
      }
    }),
  }
}

export function checkChallenge(controls: Awaited<ReturnType<typeof challenge>>) {
  assert.equal(controls.growth.status, 'Derived')
  assert.ok(controls.growth.answer.endsWith('1 of 3 comparable series: TD Bank Group.'))
  assert.equal(new Set(controls.growth.labels).size, 12)
  assert.equal(controls.growth.onlyPrimary, true)
  const [absent, prior, mixed, without] = controls.scopes
  assert.equal(absent.status, 'Unknown')
  assert.ok(absent.citations.every((c) => c.known <= '2026-02-28'))
  assert.equal(mixed.status, 'Conflict')
  assert.deepEqual(mixed.citations.map((c) => c.value).sort(), [3_800_123_000, 4_461_461_000])
  assert.ok(mixed.citations.some((c) => c.title === contradiction.title))
  assert.ok(mixed.citations.every((c) => c.unit === 'USD'))
  for (const successful of [prior, without]) {
    assert.equal(successful.status, 'Reported')
    assert.equal(successful.citations.length, 1)
    const [ref] = successful.citations
    assert.equal(ref.known, '2026-06-30')
    assert.equal(ref.value, expected[2].net[1])
    assert.equal(ref.unit, 'USD')
  }
}

type RecordCell = ReturnType<typeof cells>[number]
export function checkGrowth(query: Reading['queries'][number], rows: RecordCell[]) {
  assert.equal(query.status, 'Derived')
  assert.equal(query.citations.length, rows.length)
  assert.equal(query.series?.length, rows.length / 2)
  for (const r of rows) {
    assert.ok(r.supported, r.label)
    assert.ok(
      query.citations.some(
        (c) =>
          c.label === r.label &&
          r.refs.some(
            (ref) => ref.locator === c.locator && ref.literal && ref.fromURL && ref.originalPage === r.page,
          ),
      ),
      r.label,
    )
  }
  // No engine calculation reused for expectations.
  for (let i = 0; i < rows.length; i += 2) {
    const start = rows[i].target,
      end = rows[i + 1].target
    const s: NonNullable<typeof query.series>[number] | undefined = query.series!.find(
      (r) => r.start === start && r.end === end,
    )
    assert.ok(s && rows[i].label.endsWith(s.label + ' FY2024'))
    assert.ok(Math.abs((end / start - 1) * 100 - s.percent) < 1e-9)
  }
}
function check(reading: Reading, single = false) {
  assert.equal(reading.supported, single ? 4 : 12)
  assert.equal(reading.wrongReported, 0)
  if (single) return checkGrowth(reading.queries[0], reading.rows.slice(2))
  const [strict, loose, fx, future] = reading.queries
  checkGrowth(strict, reading.rows)
  checkGrowth(loose, reading.rows)
  assert.ok(strict.answer.endsWith('1 of 3 comparable series: TD Bank Group.'))
  assert.ok(loose.answer.endsWith('2 of 3 comparable series: Agnico Eagle, TD Bank Group.'))
  assert.equal(fx.status, 'Unknown')
  assert.equal(future.status, 'Unknown')
}

export async function run(dir: string) {
  const { reports, sources } = await raw(dir)
  const first = inspect(
    await openPacket(sources.filter((s) => s.entity === expected[0].entity)),
    expected.slice(0, 1),
  )
  const mixed = inspect(await openPacket(sources), expected)
  const manual = inspect(await readResearch('research/canada.atlas.json'), expected)
  // Keep the *original* input revision comparable across the page-limit change.
  const aem = expected[2]
  const parts = await chunks(readFileSync(join(dir, aem.name)), aem)
  const split = inspect(await openPacket([...sources.slice(0, 2), ...parts]), expected)
  const controls = await challenge(sources, 8)
  const { revision, pages, entries, supported, wrongReported } = split
  const replay = {
    revision,
    pages,
    entries,
    supported,
    wrongReported,
    answer: split.queries[0].answer,
    citations: split.queries[0].citations.length,
  }
  return {
    result: { engine: fingerprint().digest, reports, first, mixed, manual, replay, controls },
    savePacket() {
      writeFileSync(join(dir, 'raw.atlas.json'), JSON.stringify({ sources }), { flag: 'wx', mode: 0o600 })
    },
    verify() {
      assert.ok(reports.every((r) => r.parts === 1))
      check(first, true)
      check(mixed)
      check(manual)
      assert.equal(revision, 'c626ca7c3a1937d6594315ec0aa173cb629f47401a72df4538ab15d499282252')
      check(split)
      assert.equal(controls.syntheticPassages, 8000)
      checkChallenge(controls)
    },
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'work/canada'
  const { result, verify, savePacket } = await run(dir)
  console.log(JSON.stringify(result, null, 2))
  if (!process.argv.includes('--observe')) verify()
  if (process.argv.includes('--packet')) savePacket()
}
