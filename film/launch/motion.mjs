// Capture only published UI: drag the actual WebGL canvas and sample the real
// CSS transitions by seeking them, not by patching application state.
import { chromium } from '@playwright/test'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1440, height: 926 },
  deviceScaleFactor: 2,
  reducedMotion: 'no-preference',
  timezoneId: 'America/Chicago',
  locale: 'en-US',
})
const cdp = await page.context().newCDPSession(page)
const base = process.env.BASE || 'http://127.0.0.1:4379/'
const dir = 'work/launch/moves'
await mkdir(dir, { recursive: true })
const errors = [],
  remote = [],
  stats = {}
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin)
    remote.push(new URL(r.url()).hostname)
})
const btn = (name) => page.getByRole('button', { name, exact: true })
const sleep = (n) => page.waitForTimeout(n)
const settle = async () => {
  await page.evaluate(() => document.fonts.ready)
  await sleep(550)
}
async function capture(name, idx, box) {
  const clip = {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
    scale: 2,
  }
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: 97,
    captureBeyondViewport: true,
    optimizeForSpeed: true,
    clip,
    fromSurface: true,
  })
  await writeFile(dir + '/' + name + idx + '.jpg', Buffer.from(data, 'base64'))
}
async function turn(name, selector, frames) {
  const canvas = page.locator(selector + '[data-ready] canvas').first()
  await canvas.waitFor()
  await settle()
  const r = await canvas.boundingBox()
  const graph = name === 'layer'
  const x = r.x + r.width * 0.5,
    y = r.y + r.height * 0.5
  console.log(name, r)
  const rad = graph
    ? Math.min(r.width * 0.42, r.height * 0.42)
    : Math.min(r.width * 0.277, r.height * 0.493)
  // Keep the captured chart at its normal reading angle and turn around it.
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 0; i < frames; i++) {
    const v = i / (frames - 1),
      k = v * v * (3 - 2 * v)
    const angle = graph ? -0.98 + 0.7 * (0.5 * k + 0.5 * v) : -0.83 + 1.1 * (0.36 * v + 0.64 * k)
    const pitch = graph
      ? 0.055 * (1 - k) - 0.085 * Math.sin(v * Math.PI)
      : 0.048 - 0.135 * Math.sin(v * Math.PI)
    await page.mouse.move(x + (angle * rad) / 1.9, y - (pitch * rad) / 1.9)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(true))))
    await capture(name, i, r)
  }
  await page.mouse.up()
  stats[name] = { frames, r }
}
try {
  await page.goto(base)
  await turn('terrain', '.armillary .space-stage', 240)
  await page.goto(base + '#/portfolio')
  await btn('Layers').click()
  await turn('layer', '.space-stage.layers', 240)
  await page.goto(base + '#/tideglass/investigate')
  await btn('Run investigation').click()
  await btn('Explore evidence').click()
  await settle()
  const dialog = page.locator('dialog:has(.proof-view)')
  const r = await dialog.boundingBox()
  console.log('deck', r)
  for (let i = 1; i <= 4; i++) {
    await page.evaluate(() => {
      const b = document.querySelector('[aria-label="Next evidence"]')
      b.click()
    })
    await page.evaluate(() => {
      const box = document.querySelector('.proof-view')
      for (const a of box.getAnimations({ subtree: true })) {
        a.pause()
        a.currentTime = 0
      }
    })
    for (let j = 0; j < 24; j++) {
      await page.evaluate((n) => {
        for (const a of document.querySelector('.proof-view').getAnimations({ subtree: true }))
          a.currentTime = (n * 1000) / 60
      }, j)
      await capture('deck' + i + '-', j, r)
    }
    await page.evaluate(() => {
      for (const a of document.querySelector('.proof-view').getAnimations({ subtree: true })) a.finish()
    })
    assert.equal(await page.locator('.proof-sheet[aria-pressed=true] b').textContent(), '0' + (i + 1))
  }
  stats.deck = { frames: 96, r }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
} finally {
  await writeFile(dir + '/motion.json', JSON.stringify({ stats, errors, remote }, null, 2))
  await browser.close()
}
