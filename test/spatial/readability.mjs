import { mkdirSync } from 'node:fs'
mkdirSync('work/space', { recursive: true })
const root = process.env.BASE || 'http://127.0.0.1:4311/'
import { chromium } from '@playwright/test'
import { writeFile } from 'node:fs/promises'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--enable-unsafe-swiftshader'],
})
const errors = []
const flat = Boolean(process.env.FLAT)
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 700))
  })
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto(root)
  await page.locator('.space-stage[data-ready]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({
    content: '*,*::before,*::after {transition:none !important;animation:none!important}',
  })
  const ids = await page
    .locator('.home-row')
    .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('href').slice(2).split('/')[0]))
  const sizes = [
    [320, 620],
    [390, 844],
    [768, 1024],
    [851, 640],
    [950, 733],
    [1088, 770],
    [1280, 720],
    [1440, 900],
    [1728, 1050],
  ]
  for (const id of ids) {
    await page.goto(root + '#/' + id)
    await page.locator('.space-stage.trace[data-ready]').waitFor()
    if (flat) await page.getByRole('button', { name: 'Switch to 2D' }).click()
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const issues = await page.evaluate(() => {
        const data = []
        if (document.documentElement.scrollWidth > innerWidth + 1) data.push('screen overflow')
        const dims = [...document.querySelectorAll('.node-caption,.vertex')].map((el) => ({
          name: el.closest('button').getAttribute('aria-description') || el.closest('button').textContent,
          box: el.getBoundingClientRect(),
        }))
        if (document.querySelector('.declutter'))
          data.push('Hidden: ' + [...document.querySelectorAll('.declutter')].map((n) => n.textContent))
        const c = document.querySelector('.graph-canvas').getBoundingClientRect()
        for (const [i, { name, box: b }] of dims.entries()) {
          if (b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1)
            data.push(
              name +
                ' clipped ' +
                JSON.stringify(
                  [b.left - c.left, b.right - c.right, b.top - c.top, b.bottom - c.bottom].map(Math.round),
                ),
            )
          for (const { name: n, box: a } of dims.slice(i + 1)) {
            const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
            const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
            if (x > 1 && y > 1)
              data.push(name + ' overlaps ' + n + ' ' + Math.round(x) + 'x' + Math.round(y))
          }
        }
        return data
      })
      if (issues.length) errors.push([id, width, issues])
    }
  }
  console.log(JSON.stringify(errors, null, 1))
  console.log(ids.length, 'cases x', sizes.length, 'viewports')
  await writeFile(
    'work/space/readability' + (flat ? '-flat' : '') + '.json',
    JSON.stringify({ ids, sizes, errors }, null, 1),
  )
  if (errors.length) process.exitCode = 1
} finally {
  await browser.close()
}
