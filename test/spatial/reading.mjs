// Local packaged build. Verify that UI channel labels reflect execution,
// including a failed nested worker. Do not infer parallelism from an icon.
import { chromium, expect } from '@playwright/test'
import { createServer, get } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const root = process.env.BASE || 'http://127.0.0.1:4311/'
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(root).hostname))
const dir = 'work/space'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--enable-unsafe-swiftshader'],
})
// A browser route alone cannot intercept every nested worker request.
// Supply the same production files on another ephemeral loopback port,
// except for a deliberate 404 on the review module.
let missing = 0
const offline = createServer((req, res) => {
  const path = req.url
  if (!path?.startsWith('/') || req.method !== 'GET') {
    res.writeHead(400).end()
    return
  }
  if (/^\/assets\/audit\.worker-[^/]+\.js$/.test(path)) {
    missing++
    res.writeHead(404).end()
    return
  }
  const request = get(new URL(root).origin + path, (upstream) => {
    res.writeHead(upstream.statusCode, upstream.headers)
    upstream.pipe(res)
  })
  request.on('error', () => res.writeHead(502).end())
})
offline.listen(0, '127.0.0.1')
await once(offline, 'listening')
const local = 'http://127.0.0.1:' + offline.address().port + '/'
const report = { browser: browser.version(), remote: 0, errors: [], checks: [] }
try {
  for (const branch of ['worker', 'local', 'import']) {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: 'en-US',
      reducedMotion: 'reduce',
    })
    p.on('pageerror', (e) => report.errors.push(e.message))
    const address = branch === 'local' ? local : root
    await p.context().route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.protocol.startsWith('http') && url.origin !== new URL(address).origin) {
        report.remote++
        return route.abort()
      }
      return route.continue()
    })
    const b = (name) => p.getByRole('button', { name, exact: true })
    const save = (name) => p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    await p.goto(address)
    if (branch === 'import') {
      await b('New project').click()
      await p.getByLabel('Project name').fill('Canadian filings')
      await b('Create & add source').click()
      await p.getByLabel('Choose source file').setInputFiles({
        name: 'Canada.atlas.json',
        mimeType: 'application/json',
        buffer: await readFile('research/canada.atlas.json'),
      })
      await b('Add collection').click()
      await expect(p.getByRole('dialog')).toHaveCount(0)
      await p.getByRole('link', { name: 'Investigate' }).click()
      await p
        .getByLabel('Investigation question')
        .fill(
          'Which companies grew net income more than 100 percentage points faster than revenue from 2024 to 2025?',
        )
    } else await p.locator('.inquire').click()
    await b('Run investigation').click()
    await expect(p.locator('.answer')).toContainText(
      branch === 'import' ? '1 of 3 comparable series: TD Bank Group' : '2 of 3',
      { timeout: 70000 },
    )
    await p.evaluate(() => document.fonts.ready)
    const rows = p.locator('.activity .review-task')
    await expect(rows).toHaveCount(2)
    if (branch === 'worker') await save('inquiry')
    const channels = []
    for (const task of await rows.all()) {
      await task.locator('summary').click()
      const check = task.locator(':scope > small')
      await expect(check).toContainText(branch === 'local' ? 'Local fallback' : 'Separate worker')
      channels.push(await check.innerText())
    }
    const prevented = branch === 'local' ? missing : 0
    if (branch === 'local')
      assert.ok(missing >= 1, 'Expected the nested module request to hit the real 404')
    if (branch === 'worker') {
      await save('branches')
      await b('Trace calculation').first().click()
      await b('Layers').click()
      await p.locator('.space-stage.layers[data-ready]').waitFor()
      await p.mouse.move(7, 6)
      await p.waitForTimeout(190)
      await save('layers-investigation')
    }
    if (branch === 'import') {
      await b('Gap').click()
      await expect(p.locator('.growth-group').filter({ hasText: 'TD Bank Group' })).toContainText(
        '+113.83 pp',
      )
      await save('canada')
    }
    report.checks.push({ branch, prevented, channels })
    await p.close()
  }
  assert.equal(report.remote, 0)
  assert.deepEqual(report.errors, [])
  console.log(report.checks)
} finally {
  await browser.close()
  offline.close()
  await writeFile(dir + '/delivery.json', JSON.stringify(report, null, 2) + '\n')
}
