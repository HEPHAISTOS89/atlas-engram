// Independent of the normalized examples. HTML snapshots are read verbatim;
// no income-statement selector, page numbers, name aliases or answers
// are passed to the extractor. Only bibliographic metadata is supplied.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readResearch, ask } from '../mcp/client.ts'
import { flattenHtml } from '../src/engine/html.ts'
import { investigate } from '../src/engine/investigate.ts'
import { key, cleared } from '../src/engine/model.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { pathToFileURL } from 'node:url'

const day = [30, 29, 28, 27, 30, 30]
const annual = day.map((d, i) => ({
  file: 'ms' + (20 + i) + '.html',
  entity: 'Microsoft',
  title: 'Microsoft · Annual report FY' + (2020 + i),
  valid: 2020 + i + '-06-30',
  known: 2020 + i + '-07-' + d,
  url: 'https://www.microsoft.com/investor/reports/ar' + (20 + i) + '/index.html',
}))
export const inputs = [
  ...annual,
  {
    file: 'transcript-ms25.html',
    entity: 'Microsoft',
    title: 'Microsoft · Q4 FY2025 earnings transcript',
    valid: '2025-06-30',
    known: '2025-07-30',
    url: 'https://www.microsoft.com/en-us/investor/events/fy-2025/earnings-fy-2025-q4',
  },
]
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
export async function runReports(path: string, save?: string) {
  const start = performance.now()
  const manifest = [] as { file: string; url: string; bytes: number; sha256: string; lines: number }[]
  const sources = inputs.map(({ file, ...s }) => {
    const raw = readFileSync(join(path, file))
    const text = flattenHtml(new TextDecoder('utf-8', { fatal: true }).decode(raw))
    manifest.push({
      file,
      url: s.url,
      bytes: raw.length,
      sha256: digest(raw),
      lines: text.split('\n').length,
    })
    return { ...s, text }
  })
  const temp = mkdtempSync(join(tmpdir(), 'atlas-public-'))
  try {
    const file = join(temp, 'raw.atlas.json')
    const data = JSON.stringify({ sources })
    writeFileSync(file, data, { mode: 0o600, flag: 'wx' })
    const t = performance.now()
    const { project, revision, pages } = await readResearch(file)
    const t1 = performance.now()
    const query = 'Did Microsoft grow R&D faster than sales from 2020 to 2025?'
    const result = ask(project, query)
    const t2 = performance.now()
    const e = evaluate(project, cleared())
    const evidence = project.docs.flatMap((doc) => doc.entries)
    const conflicts = [...e.nodes.values()].filter((n) => n.status === 'Conflict').map((n) => n.label)
    // Targets independently transcribed for evaluation only (millions USD).
    const gold = [
      [143015, 168088, 198270, 211915, 245122, 281724],
      [19269, 20716, 24512, 27195, 29510, 32488],
      [44281, 61271, 72738, 72361, 88136, 101832],
    ]
    const checks = ['Revenue', 'R&D', 'Net income'].flatMap((metric, i) =>
      gold[i].map((m, j) => {
        const label = 'Microsoft · ' + metric + ' FY' + (2020 + j)
        const n = e.nodes.get(key(label))
        return {
          label,
          expected: m * 1e6,
          observed: n?.value,
          unit: n?.unit,
          status: n?.status,
          passed: n?.unit === 'USD' && n?.value === m * 1e6 && n.status === 'Reported',
          references: n?.refs.map((r) => ({
            document: e.byId.get(r.doc)?.title,
            locator: e.byId.get(r.doc)?.entries[r.index].locator,
          })),
        }
      }),
    )
    const searches = [
      'Why did Microsoft research and development expenses increase in 2025?',
      'How did operating efficiently affect the operating margin?',
      'What is the margin impact of Azure efficiency gains?',
      'Did the CEO attribute 2025 R&D growth to a management buyout?',
    ].map((question) => {
      const r = investigate(project, cleared(), question)
      return {
        question,
        status: r.status,
        steps: r.steps.map((s) => s.actor),
        sources: r.cited.map(({ doc, index }) => {
          const d = e.byId.get(doc)!
          return { source: d.title, locator: d.entries[index].locator }
        }),
      }
    })
    if (save) writeFileSync(save, data, { mode: 0o600, flag: 'wx' })
    return {
      manifest,
      revision,
      pages,
      documents: project.docs.length,
      bytes: Buffer.byteLength(data),
      entries: evidence.length,
      numericObservations: evidence.filter((x) => typeof x.value === 'number').length,
      conflicts,
      query,
      status: result.status,
      answer: result.answer,
      output: result.statements?.map((s) => s.series),
      passed: checks.filter((c) => c.passed).length,
      checks,
      searches,
      ms: { html: t - start, mcpAndExtract: t1 - t, question: t2 - t1 },
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, save] = process.argv.slice(2)
  if (!folder) throw Error('Usage: node research/reports.ts <local HTML directory> [new.atlas.json]')
  const output = await runReports(folder, save)
  console.log(JSON.stringify(output, null, 2))
  if (
    output.passed !== 18 ||
    output.status !== 'Derived' ||
    !output.answer.includes('68.6024%') ||
    !output.answer.includes('96.9891%')
  )
    process.exitCode = 1
}
