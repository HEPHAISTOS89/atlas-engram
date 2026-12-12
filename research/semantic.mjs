// Browser check for the production build of the local MiniLM worker.
// Does not write to the app's source files. Run: node research/semantic.mjs
import fs from 'node:fs/promises'
import { resolve } from 'node:path'
import { build, preview } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'

await fs.mkdir('work', { recursive: true })
const root = await fs.mkdtemp(resolve('work/semantic-'))
let host, browser
try {
  const html = resolve(root, 'index.html')
  await fs.writeFile(
    html,
    `<!doctype html><html lang="en"><head><link rel="icon" href="data:,"><title>ATLAS test</title></head>
  <body><script type="module">
  import {findRelated, clearModel} from '../../src/neural/index.ts'
  import {makeProject, cleared} from '../../src/engine/model.ts'
  globalThis.neural={findRelated,clearModel,makeProject,cleared}
  </script></body></html>`,
  )
  const outDir = resolve(root, 'dist')
  await build({
    root,
    configFile: false,
    publicDir: resolve('public'),
    base: './',
    logLevel: 'error',
    worker: { format: 'es' },
    build: { target: 'es2022', outDir },
  })
  host = await preview({
    root,
    configFile: false,
    logLevel: 'error',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  })
  const url = host.resolvedUrls.local[0]
  browser = await chromium.launch({
    channel: process.env.ATLAS_BROWSER || 'chrome',
  })
  const page = await browser.newPage()
  const external = []
  page.on('pageerror', (err) => console.error(err))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text())
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(url)) external.push(req.url())
  })
  await page.goto(url)
  await page.waitForFunction(() => !!globalThis.neural)
  const result = await page.evaluate(async () => {
    const { makeProject, cleared, findRelated, clearModel } = globalThis.neural
    const p = makeProject('test', 'Local retrieval')
    const examples = [
      ['The laboratory uses a microscope to study bacteria.', 'medical research equipment'],
      ['New solar panels increased electricity production.', 'clean energy generation'],
      ['The tennis team won the championship.', 'sporting victory'],
      ['The university now offers discounted bus tickets.', 'student public transport'],
      ['Employees will receive higher wages this year.', 'worker salary increase'],
      ['Precipitation is expected throughout the week.', 'rain forecast'],
    ]
    p.docs = examples.map(([quote], i) => ({
      id: 's' + i,
      entries: [{ quote, label: 'Topic ' + i, value: quote, locator: 'test' }],
      known: '2022-02-02',
      valid: '2022-01-01',
      owners: [],
      text: quote,
      title: 'Note ' + i,
    }))
    const matched = [],
      elapsed = []
    for (const [, query] of examples) {
      const start = performance.now()
      const r = await findRelated(p, cleared(), query)
      matched.push(r[0]?.id)
      elapsed.push(Math.round(performance.now() - start))
    }
    const excluded = (await findRelated(p, { ...cleared(), excluded: ['s0'] }, examples[0][1])).some(
      (r) => r.id === 'f:topic 0',
    )
    const future = await findRelated(p, { ...cleared(), known: '2022-01-31' }, 'medical')
    clearModel()
    return { matched, elapsed, excluded, future }
  })
  console.log(
    'MiniLM local / illustrative English paraphrases. Search time (ms), first request includes cold start:',
    result,
  )
  assert.deepEqual(external, [])
  assert.deepEqual(
    result.matched,
    Array.from({ length: 6 }, (_, i) => 'f:topic ' + i),
  )
  assert.deepEqual(result.future, [])
  assert.equal(result.excluded, false)
} finally {
  await browser?.close()
  await host?.close()
  await fs.rm(root, { recursive: true, force: true })
}
