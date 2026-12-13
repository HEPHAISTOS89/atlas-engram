import { digest, fingerprint } from './transfer.ts'
import { loadSources } from './filings.ts'
import { openPacket, cells, checkGrowth } from './canada.ts'
import { ask } from '../mcp/client.ts'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// Extra industry chosen after correcting the initial three PDFs. No case names,
// amounts or locations from here are provided to the engine beyond metadata.
const energy = {
  entity: 'Enbridge',
  name: 'enbridge.pdf',
  url: 'https://www.enbridge.com/investment-center/reports-and-sec-filings/-/media/Enb/Documents/Investor-Relations/2025/2025_Q4_Financial_Statements_MDA_Final.pdf?hash=3093B35A6A8F697F9D2DC805DD34D916&rev=89702036ee3f4ac1998fe401637ad605',
  title: 'Enbridge · FY2025 financial statements',
  valid: '2025-12-31',
  known: '2026-03-31',
  sha: 'ac9f0cdb36af7f9282bb42c2db48af1c93923140761fe9a0900b5a2931087bd1',
  page: 6,
  pages: 124,
  currency: 'CAD',
  divisor: 1e6,
  revenue: [53_473_000_000, 65_194_000_000],
  net: [5_631_000_000, 7_789_000_000],
}
const garment = {
  entity: 'Gildan',
  name: 'gildan.pdf',
  url: 'https://gildancorp.com/media/uploads/events/event/press_release/bgildan_q4_2025_earnings_press_release.pdf',
  title: 'Gildan · Q4 and FY2025 results',
  valid: '2025-12-28',
  known: '2026-03-31',
  sha: '06271dba837b5458e8b15154106d943794d8071776ecc7e6f171ff6bc696d9b6',
  page: 27,
  pages: 28,
  currency: 'USD',
  divisor: 1e3,
  revenue: [3_270_590_000, 3_619_236_000],
  net: [400_865_000, 398_879_000],
}
const apparel = process.argv.includes('--apparel')
const target = apparel ? garment : energy
const { name, url, entity, title, valid, known, sha, pages } = target
const dir = process.argv.slice(2).find((s) => !s.startsWith('--')) ?? 'work/canada'
assert.equal(digest(join(dir, name)), sha)
const manifest = { engine: fingerprint().digest, name, sha, pages }
const question = 'Did ' + entity + ' net income grow faster than revenue from 2024 to 2025?'
const income = 'What was ' + entity + ' operating income in 2025?'
const acquisition = 'When did Gildan complete its acquisition of HanesBrands?'
const expectedOperating = apparel ? 619_938_000 : 10_958_000_000
async function collect() {
  const sources = await loadSources(dir, [{ entity, title, valid, known, url, file: name }])
  assert.equal(sources[0].text.split('\f').length, pages)
  const data = await openPacket(sources)
  const rows = cells(data.project, [target])
  const queries = [question, income].map((q) => {
    const { status, answer, statements, citations } = ask(data.project, q)
    return {
      question: q,
      status,
      answer,
      series: statements?.flatMap((s) => s.series ?? []),
      citations: citations.map(({ label, value, unit, locator }) => ({ label, value, unit, locator })),
    }
  })

  const acquisitionResult = () => {
    const { status, answer, citations } = ask(data.project, acquisition)
    const witnesses = citations.filter(
      ({ quote }) =>
        /HanesBrands/i.test(quote) && /December\s+1,\s+2025/.test(quote) && /complet/i.test(quote),
    )
    return {
      question: acquisition,
      status,
      expectedDate: 'December 1, 2025',
      originalPage: 1,
      leads: citations.map((c) => c.locator),
      datedExcerpts: witnesses.map((c) => c.locator),
      dateClaim: status === 'Reported' && /December\s+1,\s+2025/.test(answer),
    }
  }
  return {
    ...manifest,
    revision: data.revision,
    entries: data.project.docs[0].entries.length,
    rows,
    queries,
    acquisition: apparel ? acquisitionResult() : undefined,
    expectedOperating,
    supported: rows.filter((r) => r.supported).length,
    wrongReported: rows.filter((r) => r.wrong).length,
  }
}
const result = await collect()
console.log(JSON.stringify(result, null, 2))
// The separate dated event is a diagnostic. Report the miss; do not count
// "Matches" as a successful answer or include this item in financial checks.
if (!process.argv.includes('--observe')) {
  const [growth, operating] = result.queries
  checkGrowth(growth, result.rows)
  assert.equal(operating.status, 'Reported')
  assert.equal(operating.citations.length, 1)
  const [ref] = operating.citations
  assert.equal(ref.value, expectedOperating)
  assert.equal(ref.unit, target.currency)
  assert.ok(
    ref.locator.startsWith('Page ' + target.page + ' · Line ') && ref.locator.includes(' · FY2025 '),
  )
}
