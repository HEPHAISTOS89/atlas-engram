// Single untouched transfer. The reader, industry and questions were fixed
// before opening the filing. The reference cells were checked in the rendered
// statement before running the reader. Do not substitute a different document.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ask } from '../mcp/client.ts'
import { cells, checkGrowth, openPacket } from './canada.ts'
import { loadSources } from './filings.ts'
import { digest, fingerprint } from './transfer.ts'

const frozen = {
  at: '2026-12-12T22:59:17.046Z',
  engine: '2536acd900b1581270f24a433d5e272f741997f078d131c0ded694cc2dcea613',
  sector: 'Canadian aerospace manufacturing',
  entity: 'Bombardier',
  sourceSelection:
    '2025 consolidated financial statements in a full issuer PDF; prefer separate statements to annual report, no clipping or alternate PDF after a run.',
  targets:
    'Revenue and consolidated net income, FY2024 and FY2025. Gold read before first run. Exact reported value, currency, printed row and page required.',
  questions: [
    'What was Bombardier revenue in 2025?',
    'Did Bombardier net income grow faster than revenue from 2024 to 2025?',
    'What was Bombardier revenue in FY2028?',
  ],
  acceptance:
    'All four cells; one exact cited reported answer; a correct two-rate comparison with all four operand citations; no answer for FY2028. Retain first observation whether pass or fail. No tuning.',
}
const source = {
  entity: frozen.entity,
  name: 'bombardier.pdf',
  title: 'Bombardier · FY2025 financial report',
  valid: '2025-12-31',
  known: '2026-03-31',
  url: 'https://cdn.financialreports.eu/financialreports/media/filings/42603/2026/RNS/42603_rns_2026-02-12_89053b4a-86f3-4e9a-9e44-f3613c55f76d.pdf',
  sha: '92cfb1f809ae4d6af23da9fd56861140bf4354306198d2f31947b09a94e894e3',
  pages: 172,
  page: 103,
  currency: 'USD',
  divisor: 1e6,
  revenue: [8_665_000_000, 9_551_000_000],
  net: [370_000_000, 928_000_000],
}
const dir = process.argv[2] ?? 'work/canada'
const { entity, title, valid, known, url, name: file } = source
assert.equal(digest(join(dir, file)), source.sha)
const engine = fingerprint().digest
const metadata = {
  frozen,
  engine,
  originalEngine: frozen.engine === engine,
  checker: digest(fileURLToPath(import.meta.url)),
  source,
}

async function measure() {
  const input = await loadSources(dir, [{ entity, title, valid, known, url, file }])
  assert.equal(input[0].text.split('\f').length, source.pages)
  const { project, revision } = await openPacket(input)
  const rows = cells(project, [source])
  const queries = frozen.questions.map((q) => {
    const { question, answer, status, citations, statements } = ask(project, q)
    return {
      question,
      status,
      answer,
      citations: citations.map(({ label, value, unit, locator }) => ({
        label,
        value: typeof value === 'number' ? value : undefined,
        unit,
        locator,
      })),
      series: statements?.flatMap((s) => s.series ?? []),
    }
  })
  const [reported, growth, absent] = queries
  const operand = rows[1],
    [ref] = reported.citations
  const revenueAnswer =
    reported.status === 'Reported' &&
    reported.citations.length === 1 &&
    operand.supported &&
    ref.value === operand.target &&
    ref.unit === source.currency &&
    ref.label === operand.label &&
    operand.refs.some(
      (r) => r.locator === ref.locator && r.literal && r.fromURL && r.originalPage === source.page,
    )
  let comparison = true
  try {
    checkGrowth(growth, rows)
    assert.match(growth.answer, /Net income had the higher rate/)
  } catch (e) {
    if (!(e instanceof assert.AssertionError)) throw e
    comparison = false
  }
  const checks = {
    allFour: rows.length === 4 && rows.every((r) => r.supported),
    revenueAnswer,
    comparison,
    futureRefusal: absent.status === 'Unknown',
  }
  return {
    ...metadata,
    revision,
    entries: project.docs[0].entries.length,
    rows,
    queries,
    supported: rows.filter((r) => r.supported).length,
    wrongReported: rows.filter((r) => r.wrong).length,
    checks,
    pass: Object.values(checks).every(Boolean),
  }
}
const result = await measure().catch((e: unknown) => ({
  ...metadata,
  error: e instanceof Error ? e.message : String(e),
  pass: false,
}))
console.log(JSON.stringify(result, null, 2))
if (!result.pass) process.exitCode = 1
