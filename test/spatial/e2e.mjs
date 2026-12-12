import { mkdirSync } from 'node:fs'
mkdirSync('work/space', { recursive: true })
import { chromium, webkit, firefox } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import crypto from 'node:crypto'
const engine = process.env.TEST_ENGINE || 'chromium'
const browser = await { chromium, webkit, firefox }[engine].launch(
  engine === 'chromium'
    ? { channel: 'chrome', headless: true, args: ['--enable-gpu', '--enable-unsafe-swiftshader'] }
    : { headless: true },
)
const root = process.env.BASE || 'http://127.0.0.1:4311/'
const report = { version: browser.version(), url: root, errors: [], axe: [], checks: [] }
const ok = (msg) => {
  report.checks.push(msg)
  console.log('PASS', msg)
}
async function monitor(options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    ...options,
  })
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.protocol.startsWith('http') && url.origin !== new URL(root).origin) {
      report.errors.push('external request ' + url.hostname)
      return route.abort()
    }
    return route.continue()
  })
  const p = await ctx.newPage()
  p.on('console', (m) => {
    if (m.type() === 'error') report.errors.push(m.text().slice(0, 700))
  })
  p.on('pageerror', (e) => report.errors.push(e.message))
  p.setDefaultTimeout(6500)
  return p
}
const wait = async (p, stage) => await p.locator('.space-stage.' + stage + '[data-ready=true]').waitFor()
const button = (p, name) => p.getByRole('button', { name, exact: true })
const overflow = async (p) =>
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'horizontal overflow at ' + p.url(),
  )
const digest = async (p) =>
  crypto
    .createHash('sha256')
    .update(await p.locator('.space-stage canvas').screenshot())
    .digest('hex')
const axe = async (p, scope) => {
  const scan = await new AxeBuilder({ page: p }).include(scope).analyze()
  report.axe.push({
    scope,
    url: p.url(),
    violations: scan.violations.map((v) => [
      v.id,
      v.impact,
      v.nodes.slice(0, 4).map((n) => [n.target, n.failureSummary]),
    ]),
  })
}
try {
  const page = await monitor()
  await page.goto(root)
  await wait(page, 'plate')
  await overflow(page)
  await axe(page, '.folio')
  const positions = await page
    .locator('.home-row')
    .evaluateAll((items) =>
      items.map((n) => [n.getAttribute('href').slice(2).split('/')[0], n.querySelector('h2').textContent]),
    )
  console.log(positions)
  assert.ok(positions.length >= 6)
  await page.locator('.space-stage canvas').press('Home')
  const first = await digest(page)
  await page.locator('.space-stage canvas').press('ArrowRight')
  assert.notEqual(await digest(page), first)
  await page.locator('.space-stage canvas').press('Home')
  assert.equal(await digest(page), first)
  ok('Home: WebGL rotation, Home resets to a deterministic pose')
  for (const [id, name] of positions) {
    const link = page.locator('.home-row[href="#/' + id + (id === 'portfolio' ? '/investigate' : '') + '"]')
    await link.hover()
    await page.locator('.inquire[href="#/' + id + '/investigate"]').waitFor()
    await link.click()
    if (id === 'portfolio') {
      await page.waitForURL(root + '#/portfolio/investigate')
      await page.locator('.workspace-tabs a[href="#/portfolio"]').click()
    }
    await wait(page, 'trace')
    assert.equal((await page.locator('h1').textContent()).trim(), name)
    await overflow(page)
    if (id === 'portfolio') await axe(page, '.spatial')
    const role = page.locator('.map-node.core')
    await role.waitFor()
    const state = await role.textContent()
    await button(page, 'Whole graph').click()
    await wait(page, 'universe')
    if (id === 'portfolio') await axe(page, '.spatial')
    const g = page.locator('.orrery g').first()
    await g.focus()
    const original = await g.getAttribute('aria-label')
    await page.keyboard.press('ArrowRight')
    assert.notEqual(await g.getAttribute('aria-label'), original)
    await page.keyboard.press('ArrowLeft')
    assert.equal(await g.getAttribute('aria-label'), original)
    await page.keyboard.press('Enter')
    await wait(page, 'trace')
    await button(page, 'Read source').click()
    await page.locator('.raw-text').waitFor()
    await page.keyboard.press('Escape')
    await button(page, 'Previous point').click()
    assert.equal(await role.textContent(), state)
    await button(page, 'Switch to 2D').click()
    await page.locator('.graph:not(.spatial) .map-node.core').waitFor()
    await button(page, 'Switch to 3D').click()
    await wait(page, 'trace')
    await button(page, 'Zoom in').click()
    await button(page, '125%').waitFor()
    await button(page, 'Fit map').click()
    await button(page, '100%').waitFor()
    await page.locator('.mark').click()
    await wait(page, 'plate')
    ok(id + ': Home CTA, map, 3D orbit keyboard → source, back, both projections and zoom')
  }
  await page.locator('.inquire').click()
  await page.waitForURL(root + '#/portfolio/investigate')
  await button(page, 'Run investigation').waitFor()
  await page.locator('.mark').click()
  await page.locator('.review-link').click()
  await page.waitForURL(root + '#/evaluation')
  ok('Investigation form present; evaluation route hash resolved (body checked outside this graph suite)')
  await page.goto(root + '#/finance')
  await wait(page, 'trace')
  const stage = page.locator('.space-stage canvas')
  const box = await stage.boundingBox()
  const a = await digest(page)
  const x = box.x + box.width * 0.28,
    y = box.y + box.height * 0.31
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 176, y + 74, { steps: 6 })
  await page.mouse.up()
  assert.notEqual(await digest(page), a)
  await button(page, 'Fit map').click()
  assert.equal(await digest(page), a)
  await button(page, 'Break the conclusion').click()
  await page.getByRole('checkbox', { name: /FY2026/ }).check()
  assert.equal(await page.locator('.map-node.lost').count(), 6)
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Unknown')
  await button(page, 'Restore all').click()
  assert.equal(await page.locator('.map-node.lost').count(), 0)
  ok('Drag rotates physical graph; deterministic fit; simulated withdrawal marks six points and restores')
  await button(page, 'Previous disclosure').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Unknown')
  assert.equal(await page.locator('.map-node.Source').count(), 1)
  await button(page, 'Next disclosure').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Yes')
  assert.equal(await page.locator('.map-node.Source').count(), 2)
  await page.getByText('Test an assumption', { exact: true }).click()
  await page.getByLabel('Observed field').selectOption('f:r&d fy2026')
  await page.getByRole('spinbutton').fill('34550000000')
  await button(page, 'Substitute').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Simulated · No')
  assert.equal(await page.locator('.map-node').filter({ hasText: 'Assumed · $34.55B' }).count(), 1)
  await button(page, 'Dispute').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Simulated · In dispute')
  assert.equal(await page.locator('.map-node.lost').count(), 0)
  await axe(page, '.spatial')
  await button(page, 'Restore all').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Yes')
  ok(
    'Time Machine hides future sources, simulation labels distinguish assumption and dispute from withdrawal',
  )
  await page.goto(root + '#/network/stress')
  await wait(page, 'trace')
  await button(page, 'Staff loss').click()
  await button(page, 'Data systems').click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Unknown')
  for (let i = 0; i < 4; i++)
    await page
      .getByRole('button', { name: /Hand over$/ })
      .first()
      .click()
  assert.equal(await page.locator('.map-node.core small').textContent(), 'Yes')
  await button(page, 'Restore all').click()
  ok('Simulated team loss and four handoffs propagate to graph')
  const hasLoss = await page.locator('.space-stage canvas').evaluate((canvas) => {
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    if (!ext) return false
    ext.loseContext()
    return true
  })
  if (hasLoss) {
    await page.locator('.graph:not(.spatial) .map-node.core').waitFor()
    await page.locator('.flat-notice').waitFor()
    ok('Real WebGL context loss switches to focused flat projection')
  }
  await page.locator('.mark').click()
  await button(page, 'My projects').click()
  assert.equal(await page.locator('.inquire').count(), 0)
  await button(page, 'New project').click()
  await page.getByLabel('Project name').fill('Synthetic: empty & private 01')
  await button(page, 'Create empty').click()
  await page.getByRole('button', { name: /Project menu: Synthetic/ }).waitFor()
  await page.locator('.mark').click()
  await wait(page, 'plate')
  await page.locator('.project-row').filter({ hasText: 'Synthetic: empty' }).waitFor()
  assert.match(await page.locator('.inquire').getAttribute('href'), /\/import$/)
  await page.locator('.inquire').click()
  await page.getByLabel('Choose source file').waitFor({ state: 'attached' })
  await page.keyboard.press('Escape')
  ok('Private empty project created in isolated browser, CTA opens source import')
  await page.context().close()
  const mobile = await monitor({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await mobile.goto(root)
  await wait(mobile, 'plate')
  await overflow(mobile)
  await mobile.locator('.inquire').tap()
  await mobile.waitForURL(root + '#/portfolio/investigate')
  await mobile.locator('.mark').tap()
  for (const [id] of positions) {
    await mobile
      .locator('.home-row[href="#/' + id + (id === 'portfolio' ? '/investigate' : '') + '"]')
      .tap()
    if (id === 'portfolio') {
      await mobile.waitForURL(root + '#/portfolio/investigate')
      await mobile.locator('.workspace-tabs a[href="#/portfolio"]').tap()
    }
    await wait(mobile, 'trace')
    await overflow(mobile)
    await mobile.locator('.space-point').nth(1).tap()
    await button(mobile, 'Previous point').tap()
    await button(mobile, 'Whole graph').tap()
    await wait(mobile, 'universe')
    const box = await mobile.locator('.space-stage canvas').boundingBox()
    const n = Math.min(box.width, box.height) * 0.42
    await mobile.touchscreen.tap(box.x + box.width * 0.5, box.y + box.height * 0.5 - n * 0.94)
    await wait(mobile, 'trace')
    await button(mobile, 'Read source').waitFor()
    await mobile.locator('.mark').tap()
  }
  await mobile.locator('.review-footer').tap()
  await mobile.waitForURL(root + '#/evaluation')
  ok(
    'Emulated phone: every case including lower rows, tap → map point → back → whole graph → pick earliest source, evaluation',
  )
  await mobile.context().close()
  const noGl = await monitor({ viewport: { width: 320, height: 635 } })
  await noGl.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith('webgl') ? null : get.call(this, type, ...args)
    }
  })
  await noGl.goto(root)
  await noGl.locator('.armillary:not(.kinetic) canvas').waitFor()
  await overflow(noGl)
  await noGl.locator('.home-row').first().click()
  await noGl.waitForURL(root + '#/portfolio/investigate')
  await noGl.locator('.workspace-tabs a[href="#/portfolio"]').click()
  await noGl.locator('.graph:not(.spatial) .map-node.core').waitFor()
  await overflow(noGl)
  await axe(noGl, '.graph')
  await button(noGl, 'Whole graph').click()
  await noGl.locator('.orrery').waitFor()
  await overflow(noGl)
  ok('No WebGL2: 2D cover and focused & full map fallback usable at 320px')
  await noGl.context().close()
  console.log('a11y', JSON.stringify(report.axe))
  assert.deepEqual(report.errors, [])
  assert.deepEqual(
    report.axe.flatMap((q) => q.violations),
    [],
  )
  report.passed = true
} finally {
  await writeFile('work/space/e2e-' + engine + '.json', JSON.stringify(report, null, 2))
  console.log('errors', report.errors)
  await browser.close()
}
