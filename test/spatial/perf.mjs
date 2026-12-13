import { mkdirSync } from 'node:fs'
mkdirSync('work/space', { recursive: true })
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--enable-unsafe-swiftshader'],
})
const summary = {
  version: browser.version(),
  url: process.env.BASE || 'http://127.0.0.1:4311/',
  errors: [],
  rows: [],
}
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  })
  p.on('console', (m) => {
    if (m.type() === 'error') summary.errors.push(m.text())
  })
  p.on('pageerror', (e) => summary.errors.push(e.message))
  await p.addInitScript(() => {
    window.drawTimes = []
    const f = WebGL2RenderingContext.prototype.clear
    WebGL2RenderingContext.prototype.clear = function (...args) {
      window.drawTimes.push(performance.now())
      return f.apply(this, args)
    }
  })
  await p.goto(summary.url)
  await p.locator('.space-stage.plate[data-ready]').waitFor()
  await p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('atlas-engram')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    const tx = db.transaction('projects', 'readwrite')
    const docs = Array.from({ length: 120 }, (_, i) => ({
      title: 'Source ' + i,
      id: 'd:' + i,
      origin: 'Imported',
      format: 'Text',
      known: '2025-01-01',
      valid: '2025-01-01',
      owners: [],
      text: 'Sample ' + i,
      entries: Array.from({ length: 100 }, (_, j) => ({
        label: 'sensor ' + i + ' ' + j,
        value: i + j,
        quote: 'sensor ' + i + ' ' + j + ': ' + (i + j),
        locator: 'Row ' + j,
      })),
    }))
    tx.objectStore('projects').put({
      id: 'load',
      title: 'Synthetic 12,000',
      origin: 'Imported',
      domain: 'Synthetic',
      tips: [],
      focus: 'd:0',
      version: 1,
      modified: '2025-01-01',
      docs,
      rules: [],
      runs: [],
      snapshots: [],
      description: '',
      question: '',
    })
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = reject
    })
    db.close()
  })
  async function measure(name, keyboard = false) {
    const stats = await p.evaluate(async (keyboard) => {
      const stage = document.querySelector('.space-stage')
      const node = stage.querySelector(keyboard ? '.space-picker' : 'canvas')
      window.drawTimes = []
      const times = []
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => requestAnimationFrame(r))
        const begin = performance.now()
        node.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: keyboard || i % 25 < 12 ? 'ArrowRight' : 'ArrowLeft',
            bubbles: true,
          }),
        )
        times.push({ begin, job: performance.now() - begin })
      }
      const gaps = times.slice(10).map((v, i) => v.begin - times[i + 9].begin)
      const spent = times.slice(10).map((v) => v.job)
      const hz = (1000 * gaps.length) / gaps.reduce((a, b) => a + b)
      const p95 = (xs) => xs.sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1]
      const p = (xs, q) => xs.toSorted((a, b) => a - b)[Math.ceil(q * xs.length) - 1]
      return {
        draws: window.drawTimes.length,
        hz,
        p50GapMs: p(gaps, 0.5),
        p95GapMs: p95(gaps),
        p99GapMs: p(gaps, 0.99),
        p95SubmitMs: p95(spent),
      }
    }, keyboard)
    console.log(name, stats)
    summary.rows.push({ name, ...stats })
    assert.ok(stats.draws >= 95)
  }
  await measure('cover')
  await p.goto(summary.url + '#/finance')
  await p.locator('.space-stage.trace[data-ready]').waitFor()
  await measure('trace')
  await p.getByRole('button', { name: 'Fit map' }).click()
  await p.getByRole('button', { name: 'Break the conclusion' }).click()
  await p.waitForTimeout(550)
  await p.evaluate(() => (window.drawTimes = []))
  await p.getByRole('checkbox', { name: /FY2026/ }).check()
  await p.waitForTimeout(1200)
  summary.cascade = await p.evaluate(() => ({
    renders: window.drawTimes.length,
    ms: window.drawTimes.at(-1) - window.drawTimes[0],
  }))
  console.log('cascade', summary.cascade)
  // The old 700ms pulse has been replaced by a single 270ms transition.
  // Bound both ends, check that it actually draws AND stops, and that
  // reduced motion does not play an abbreviated copy of the animation.
  assert.ok(
    summary.cascade.ms >= 235 && summary.cascade.ms < 410 && summary.cascade.renders >= 10,
    '270ms dependency change must finish, including during scope resize',
  )
  assert.match(await p.locator('.map-node.core').innerText(), /Unknown/)
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForTimeout(140)
  await p.evaluate(() => (window.drawTimes = []))
  await p.getByRole('button', { name: 'Restore all' }).click()
  await p.waitForTimeout(540)
  summary.reduced = await p.evaluate(() => ({
    renders: window.drawTimes.length,
    ms: window.drawTimes.at(-1) - window.drawTimes[0],
  }))
  assert.ok(
    summary.reduced.renders > 0 && summary.reduced.renders <= 6 && summary.reduced.ms < 190,
    'No sustained rendering when reduced motion is requested',
  )
  assert.match(await p.locator('.map-node.core').innerText(), /Yes/)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto(summary.url + '#/portfolio')
  await p.getByRole('button', { name: 'Whole graph' }).click()
  await p.locator('.space-stage.universe[data-ready]').waitFor()
  await measure('128-point universe')
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await p.locator('.space-stage.layers[data-ready]').waitFor()
  await measure('128-point layers')
  await p.goto(summary.url + '#/load')
  await p.reload()
  await p.waitForSelector('.space-stage.trace[data-ready]', { timeout: 20000 })
  const start = Date.now()
  await p.getByRole('button', { name: 'Whole graph' }).click()
  await p.locator('.space-stage.universe[data-ready]').waitFor({ timeout: 20000 })
  summary.transitionMs = Date.now() - start
  await p.locator('.graph').screenshot({ path: 'work/space/density.png' })
  await measure('12,120-point universe')
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await p.locator('.space-stage.layers[data-ready]').waitFor()
  await measure('12,120-point layers')
  await p.getByRole('button', { name: 'Layers', exact: true }).click()
  await p.locator('.space-stage.universe[data-ready]').waitFor()
  await measure('12,120-point keyboard picking', true)
  await p.locator('.space-picker').press('End')
  console.log(await p.locator('.space-picker').getAttribute('aria-label'))
  await p.locator('.space-picker').press('Enter')
  await p.locator('.space-stage.trace[data-ready]').waitFor({ timeout: 20000 })
  assert.equal(await p.locator('.finding .result').innerText(), '218')
  assert.deepEqual(summary.errors, [])
  summary.passed = true
} finally {
  await writeFile('work/space/perf.json', JSON.stringify(summary, null, 2))
  await browser.close()
}
