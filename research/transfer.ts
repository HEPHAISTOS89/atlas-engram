// Prospective transfer protocol: compile this list from the financial statements
// before the first run. No need for a UI fixture, per-company rule or normalized
// table. The source reader receives no expected measurements or page numbers.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { readResearch, ask } from '../mcp/client.ts'
import { loadSources } from './filings.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { key } from '../src/engine/model.ts'

type Target = {
  entity: string
  file: string
  valid: string
  known: string
  title: string
  url: string
  periods: string[]
  gold: Record<string, number[]>
  questions: string[]
}
export const targets: Target[] = [
  {
    entity: 'Stryker',
    file: 'syk.pdf',
    valid: '2025-12-31',
    known: '2026-03-31',
    title: 'Stryker · FY2025 10-K',
    url: 'https://s22.q4cdn.com/857738142/files/doc_financials/2025/q4/syk10k12312025.pdf',
    periods: ['FY2025', 'FY2024', 'FY2023'],
    gold: {
      Revenue: [25116, 22595, 20498],
      'Gross profit': [16065, 14440, 13058],
      'Operating income': [4889, 3689, 3888],
      'Net income': [3246, 2993, 3165],
    },
    questions: [
      'Did Stryker operating income outpace sales growth from 2023 to 2025?',
      'How did Stryker net income grow from 2024 to 2025?',
      'Stryker revenue in 2029',
    ],
  },
  {
    entity: 'Visa',
    file: 'visa.pdf',
    valid: '2025-09-30',
    known: '2025-10-28',
    title: 'Visa · FY2025 Q4 earnings release',
    url: 'https://s1.q4cdn.com/050606653/files/doc_financials/2025/q4/Q4-2025-Earnings-Release_vF.pdf',
    periods: ['Q4 FY2025', 'Q4 FY2024', 'FY2025', 'FY2024'],
    gold: {
      Revenue: [10724, 9617, 40000, 35926],
      'Operating income': [6148, 6349, 23994, 23595],
      'Net income': [5090, 5318, 20058, 19743],
    },
    questions: [
      'How did Visa net income change from 2024 to 2025?',
      'What was Visa revenue growth from Q4 FY2024 to Q4 FY2025?',
      'How much did Visa spend on R&D in 2025?',
    ],
  },
]
export const digest = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
export function fingerprint() {
  const paths = ['src/engine', 'mcp']
    .flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((p) => /\.[mt]?[jt]s$/.test(p))
        .map((p) => relative('.', join(root, p))),
    )
    .sort()
  const files = Object.fromEntries(paths.map((p) => [p, digest(p)]))
  return { digest: createHash('sha256').update(JSON.stringify(files)).digest('hex'), files }
}
export async function holdout(dir: string, entries: Target[] = targets) {
  const engine = fingerprint()
  const cases = []
  const start = performance.now()
  const tmp = mkdtempSync(join(tmpdir(), 'atlas-unseen-'))
  try {
    for (const [i, f] of entries.entries()) {
      const sha256 = digest(join(dir, f.file))
      const t = performance.now()
      try {
        const sources = await loadSources(dir, [f])
        const file = join(tmp, i + '.atlas.json')
        writeFileSync(file, JSON.stringify({ sources }), { flag: 'wx', mode: 0o600 })
        const { project, revision, pages } = await readResearch(file)
        const e = evaluate(project)
        const document = project.docs[0]
        const rows = Object.entries(f.gold).flatMap(([metric, levels]) =>
          f.periods.map((period, j) => {
            const label = f.entity + ' · ' + metric + ' ' + period
            const n = e.nodes.get(key(label))
            const refs = (n?.refs || []).map((r) => document.entries[r.index])
            const intact =
              refs.length > 0 &&
              refs.every((x) => {
                const pos = x.locator.match(/(?:Page (\d+) · )?Line (\d+)/)
                return (
                  !!pos &&
                  document.text
                    .split('\f')
                    [Number(pos[1] || 1) - 1]?.split('\n')
                    [Number(pos[2]) - 1]?.includes(x.quote)
                )
              })
            const expected = levels[j] * 1000000
            return {
              label,
              expected,
              found: n?.value,
              status: n?.status || 'absent',
              unit: n?.unit,
              locations: refs.map((r) => r.locator),
              passed: n?.status === 'Reported' && n.value === expected && n.unit === 'USD' && intact,
            }
          }),
        )
        const queries = f.questions.map((q) => {
          const r = ask(project, q)
          return {
            question: q,
            status: r.status,
            answer: r.answer,
            refs: r.citations.map((c) => c.locator),
          }
        })
        cases.push({
          entity: f.entity,
          sha256,
          file: f.file,
          url: f.url,
          elapsedMs: performance.now() - t,
          pages,
          revision,
          indexed: document.entries.length,
          checked: rows.length,
          passed: rows.filter((x) => x.passed).length,
          wrongReported: rows.filter((x) => x.status === 'Reported' && !x.passed).length,
          rows,
          queries,
        })
      } catch (err) {
        const checked = Object.values(f.gold).flat().length
        const message = String(err)
          .replaceAll(tmp, '<temporary directory>')
          .replaceAll(process.cwd(), '<source directory>')
        cases.push({
          entity: f.entity,
          sha256,
          file: f.file,
          url: f.url,
          elapsedMs: performance.now() - t,
          checked,
          passed: 0,
          error: message,
        })
      }
    }
    return {
      engine,
      elapsedMs: performance.now() - start,
      total: cases.reduce((a, c) => a + c.checked, 0),
      passed: cases.reduce((a, c) => a + c.passed, 0),
      cases,
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await holdout(process.argv[2]), null, 2))
