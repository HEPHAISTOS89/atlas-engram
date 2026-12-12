import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { textLayer } from '../src/engine/pdf.ts'
import { flattenHtml } from '../src/engine/html.ts'
import { readResearch, ask } from '../mcp/client.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { key } from '../src/engine/model.ts'
import { pathToFileURL } from 'node:url'
import { inputs } from './reports.ts'
const annual = ['FY2025', 'FY2024', 'FY2023']
// Report dates here are conservative evidence cutoffs, not asserted initial
// publication times. The human reference sheets below are never sent to MCP.
export const filings = [
  {
    entity: 'Intuit',
    file: 'intu.html',
    valid: '2025-07-31',
    known: '2025-09-03',
    title: 'Intuit · FY2025 · 10-K',
    url: 'https://investors.intuit.com/sec-filings/all-sec-filings/content/0000896878-25-000035/intu-20250731.htm',
    periods: annual,
    gold: {
      Revenue: [18831, 16285, 14368],
      'R&D': [2928, 2754, 2539],
      'Operating income': [4923, 3630, 3141],
      'Net income': [3869, 2963, 2384],
    },
  },
  {
    entity: 'Starbucks',
    file: 'sbux.pdf',
    valid: '2025-09-28',
    known: '2025-12-31',
    title: 'Starbucks · FY2025 · 10-K',
    url: 'https://s203.q4cdn.com/326826266/files/doc_financials/2025/q4/SBUX-9-28-2025-10-K-FINAL.pdf',
    periods: annual,
    gold: {
      Revenue: [37184.4, 36176.2, 35975.6],
      'Operating income': [2936.6, 5408.8, 5870.8],
      'Net income': [1856.4, 3760.9, 4124.5],
    },
  },
  {
    entity: 'Adobe',
    file: 'adbe.pdf',
    valid: '2025-05-30',
    known: '2025-06-30',
    title: 'Adobe · Q2 FY2025 · 10-Q',
    url: 'https://www.adobe.com/cc-shared/assets/investor-relations/pdfs/adbe-10q-q225-final.pdf',
    periods: ['Q2 FY2025', 'Q2 FY2024'],
    gold: {
      Revenue: [5873, 5309],
      'R&D': [1082, 984],
      'Operating income': [2109, 1885],
      'Net income': [1691, 1573],
    },
  },
]
export async function loadSources(dir: string, entries: typeof inputs) {
  const sources = []
  for (const { file, entity, title, url, valid, known } of entries) {
    const bytes = readFileSync(join(dir, file))
    const pdf = file.endsWith('.pdf')
    const text = pdf
      ? await textLayer(
          getDocument({
            data: new Uint8Array(bytes),
            useSystemFonts: true,
            disableFontFace: true,
            isOffscreenCanvasSupported: false,
            verbosity: 0,
          }),
        )
      : flattenHtml(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    sources.push({ entity, title, url, valid, known, format: pdf ? 'PDF' : 'Text', text })
  }
  return sources
}
export async function runFilings(dir: string, ms?: string, save?: string) {
  const temp = mkdtempSync(join(tmpdir(), 'atlas-raw-'))
  try {
    const started = performance.now()
    const sources = await loadSources(dir, filings)
    if (ms) sources.push(...(await loadSources(ms, inputs)))
    const raw = JSON.stringify({ sources })
    const path = join(temp, 'packet.atlas.json')
    writeFileSync(path, raw, { flag: 'wx', mode: 0o600 })
    const t1 = performance.now()
    const { project, pages, revision } = await readResearch(path)
    const t2 = performance.now()
    const e = evaluate(project)
    const checked = filings.map(({ file, entity, periods, gold, url }) => {
      const hash = createHash('sha256')
        .update(readFileSync(join(dir, file)))
        .digest('hex')
      const doc = project.docs.find((d) => d.url === url)!
      const rows = Object.entries(gold).flatMap(([metric, levels]) =>
        periods.map((p, j) => {
          const label = entity + ' · ' + metric + ' ' + p
          const n = e.nodes.get(key(label))
          const refs = n?.refs.filter((r) => r.doc === doc.id).map((r) => doc.entries[r.index])
          const literal = refs?.every(({ locator, quote }) => {
            const pos = locator.match(/(?:Page (\d+) · )?Line (\d+)/)
            return (
              !!pos &&
              doc.text.split('\f')[Number(pos[1] || 1) - 1].split('\n')[Number(pos[2]) - 1].includes(quote)
            )
          })
          const expected = Math.round(levels[j] * 1e6)
          return {
            label,
            expected,
            value: n?.value,
            unit: n?.unit,
            verified:
              n?.status === 'Reported' &&
              n?.unit === 'USD' &&
              n?.value === expected &&
              !!refs?.length &&
              literal,
            locators: refs?.map((x) => x.locator),
            roundedContexts: n?.rounded?.length || 0,
          }
        }),
      )
      return {
        file,
        hash,
        url,
        rows,
        entries: doc.entries.length,
        correct: rows.filter((x) => x.verified).length,
      }
    })
    const questions = [
      'Compare Intuit and Starbucks revenue growth from 2023 to 2025.',
      'Did Adobe R&D outpace revenue from Q2 FY2024 to Q2 FY2025?',
      'Did Starbucks research spending grow faster than sales from 2023 to 2025?',
      ...(ms ? ['Compare Intuit and Microsoft research and development growth from 2023 to 2025.'] : []),
    ]
    const runs = questions.map((question) => {
      const answer = ask(project, question)
      return {
        question,
        answer: answer.answer,
        status: answer.status,
        citations: answer.citations.map((c) => ({ title: c.title, locator: c.locator })),
      }
    })
    if (save) writeFileSync(save, raw, { flag: 'wx', mode: 0o600 })
    return {
      revision,
      pages,
      documents: project.docs.length,
      entries: project.docs.reduce((n, d) => n + d.entries.length, 0),
      verified: checked.reduce((n, d) => n + d.correct, 0),
      total: checked.flatMap((d) => d.rows).length,
      checked,
      runs,
      ms: { flatten: t1 - started, mcp: t2 - t1, verificationAndQuestions: performance.now() - t2 },
    }
  } finally {
    rmSync(temp, { force: true, recursive: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, ms, save] = process.argv.slice(2)
  if (!dir) throw Error('Usage: node research/filings.ts dir [microsoftDir] [new.local.atlas.json]')
  const r = await runFilings(dir, ms, save)
  console.log(JSON.stringify(r, null, 2))
  assert.equal(r.verified, r.total)
  assert.equal(r.runs[0].status, 'Derived')
  assert.equal(r.runs[1].status, 'Derived')
  assert.equal(r.runs[2].status, 'Unknown')
}
