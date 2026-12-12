// A post-release transfer check, first run on the public v2.0.0 tag.
// The Expedia PDF is tested separately from the hand-transcribed CSV packet.
import { holdout, digest } from './transfer.ts'
import { readResearch, ask } from '../mcp/client.ts'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const question =
  'Which companies grew operating income more than 10 percentage points faster than revenue from 2024 to 2025?'
export const travel = {
  entity: 'Expedia Group',
  title: 'Expedia Group · Full year 2025 results',
  url: 'https://s202.q4cdn.com/757635260/files/doc_financials/2025/q4/Earnings-Release-Q4-2025_FINAL.pdf',
  file: 'expe.pdf',
  valid: '2025-12-31',
  known: '2026-02-12',
  periods: ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
  gold: {
    Revenue: [3547, 3184, 14733, 13691],
    'Operating income': [420, 216, 1871, 1319],
    'Net income': [212, 301, 1301, 1224],
  },
  questions: [
    'Did Expedia Group operating income grow faster than revenue from 2024 to 2025?',
    'What was Expedia Group operating margin in Q4 FY2025?',
    'What was Expedia Group revenue in FY2028?',
  ],
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? 'work/blind'
  assert.equal(
    digest(join(dir, travel.file)),
    '27c34bbb4334f0988d20e38506b40e21ae06fa1895862e560acbd2105954b92f',
  )
  const single = await holdout(dir, [travel])
  const { project, pages, revision } = await readResearch('research/travel.atlas.json')
  const { answer, status, citations } = ask(project, question)
  const pair = {
    question,
    status,
    answer,
    pages,
    revision,
    references: citations.map((c) => ({ locator: c.locator, quote: c.quote })),
  }
  console.log(JSON.stringify({ ...single, pair }, null, 2))
  assert.equal(single.passed, 12)
  assert.equal(single.cases[0].wrongReported, 0)
  assert.equal(pair.references.length, 8)
  assert.match(answer, /1 of 2 comparable series: Expedia Group/)
  assert.deepEqual(
    single.cases[0].queries?.map((q) => q.status),
    ['Derived', 'Derived', 'Unknown'],
  )
}
