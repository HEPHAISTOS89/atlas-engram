// Exercise the built UI with fresh stock browsers. No project data or browser
// profiles are reused. Keep screenshots out of git; publish counts, not DOMs.
import { chromium } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
const root = process.env.BASE || 'http://127.0.0.1:4311/'
mkdirSync('work/routes', { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const report = { browser: browser.version(), rows: [], errors: [] }
try {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      locale: 'en-US',
    })
    const p = await ctx.newPage()
    const b = (name) => p.getByRole('button', { name, exact: true })
    const go = async (path) => {
      await p.goto(root + '#/' + path)
    }
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => report.errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') report.errors.push(m.text())
    })
    const capture = async (name, ready) => {
      if (ready) await p.locator(ready).first().waitFor({ state: 'visible', timeout: 60000 })
      await p.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      })
      const clipping = await p.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      const scan = await new AxeBuilder({ page: p }).analyze()
      const violations = scan.violations.map((v) => ({
        id: v.id,
        level: v.impact,
        count: v.nodes.length,
        examples: v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
      }))
      // Audit the actual text paint and nearest opaque ancestor on requests
      // flagged for manual review. A moving canvas/gradient still needs a
      // visual check; this is not a declaration of WCAG compliance.
      const contrast = []
      for (const item of scan.incomplete.filter((v) => v.id === 'color-contrast')) {
        for (const target of item.nodes) {
          if (target.target.length !== 1 || typeof target.target[0] !== 'string') continue
          const style = await p
            .locator(target.target[0])
            .first()
            .evaluate((el) => {
              const get = (s) => s.match(/[0-9.]+/g)?.map(Number) || []
              const fg = get(getComputedStyle(el).color)
              let bg,
                layered = false,
                opacity = 1
              for (let up = el; up; up = up.parentElement) {
                const style = getComputedStyle(up)
                opacity *= Number(style.opacity)
                const color = get(style.backgroundColor)
                if (
                  style.backgroundImage !== 'none' ||
                  (color.length === 4 && color[3] > 0 && color[3] < 1)
                )
                  layered = true
                if (color.length === 3 || color[3] === 1) {
                  bg = color.slice(0, 3)
                  break
                }
              }
              if (!bg || fg.length !== 3) return { fg, bg, ratio: null }
              const lum = (rgb) =>
                rgb.reduce((tot, v, i) => {
                  const s = v / 255
                  return (
                    tot +
                    [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
                  )
                }, 0)
              const a = lum(bg),
                b = lum(fg.map((v, i) => bg[i] + (v - bg[i]) * opacity))
              return {
                fg,
                bg,
                layered,
                opacity,
                ratio: +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2),
              }
            })
          contrast.push({ target: target.target[0], ...style })
        }
      }
      report.rows.push({
        contrast,
        name,
        width: w,
        clipping,
        passedRules: scan.passes.length,
        manualReview: scan.incomplete.map((i) => i.id),
        manualTargets: scan.incomplete.map((i) => ({ id: i.id, targets: i.nodes.map((n) => n.target) })),
        violations,
      })
      await p.screenshot({ path: 'work/routes/' + name + '-' + w + '.png', animations: 'disabled' })
      console.log(
        name,
        w,
        clipping,
        violations.map((x) => x.id),
      )
      if (violations.length || clipping > 1) process.exitCode = 1
    }
    await p.goto(root)
    await capture('library', '.home-row')
    await go('portfolio/investigate')
    await capture('question', '.inspector')
    await b('Run investigation').click()
    await capture('report', '.answer')
    await p
      .getByRole('button', { name: /Open reference/ })
      .first()
      .click()
    await capture('reference', 'dialog .highlighted')
    await p.keyboard.press('Escape')
    await go('finance')
    await capture('map', '.map-node.core')
    await b('Whole graph').click()
    await capture('universe', '.orrery')
    await go('finance/stress')
    await p.getByRole('checkbox', { name: /FY2026/ }).check()
    await capture('break', '.impact')
    await go('finance/time')
    await p.getByText('Compare two dates').click()
    await p.getByLabel('Comparison cutoff').fill('2026-11-02')
    await capture('rewind', '.time-pair')
    await go('network/sources')
    await b('Conflicts').click()
    await capture('conflicts', '.conflict-lab')
    await go('network/stress')
    await b('Staff loss').click()
    await b('Data systems').click()
    await capture('people', '.handoff-panel')
    await go('evaluation')
    await capture('ranking', '.rank-plot')
    await b('Answers').click()
    await capture('answers', '.study table')
    await b('Scale').click()
    await capture('scale', '.timings')
    await b('Reproduce').click()
    await capture('probes', '.replay-form')
    await go('')
    await b('New project').click()
    await p.getByLabel('Project name').fill('Accessibility review')
    await b('Create & add source').click()
    await capture('import', 'dialog #note')
    await ctx.close()
  }
  if (report.errors.length) process.exitCode = 1
} finally {
  await browser.close()
  writeFileSync('work/routes/access.json', JSON.stringify(report, null, 2))
}
