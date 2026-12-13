import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const out = 'work/launch/take',
  BASE = process.env.BASE || 'http://127.0.0.1:4379/'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const prod = process.env.TAKE === 'final'
const p = await browser.newPage({
  viewport: { width: 1440, height: 926 },
  deviceScaleFactor: prod ? 2 : 1,
  reducedMotion: 'no-preference',
  timezoneId: 'America/Chicago',
  locale: 'en-US',
})
const errors = [],
  remote = [],
  receipt = {},
  actions = [],
  shots = {}
p.setDefaultTimeout(28000)
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 650))
})
p.on('request', (r) => {
  if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(BASE).origin)
    remote.push(new URL(r.url()).hostname)
})
const b = (name) => p.getByRole('button', { name, exact: true })
const el = (selector) => p.locator(selector).first()
const wait = (ms) => p.waitForTimeout(ms)
async function shot(name, selectors = [], pause = 380) {
  await p.evaluate(() => document.fonts.ready)
  if (pause) await wait(pause)
  const r = await p.evaluate(() => ({
    w: innerWidth,
    h: innerHeight,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }))
  assert.ok(r.overflow < 2, 'overflow ' + name + ':' + r.overflow)
  for (const css of selectors) {
    const o = typeof css === 'string' ? el(css) : css[1]
    const box = await o.boundingBox()
    if (!box) throw Error('Missing ' + css)
    r[typeof css === 'string' ? css : css[0]] = box
  }
  await p.screenshot({ path: out + '/' + name + '.png', timeout: 12000 })
  shots[name] = r
  console.log(name)
}
async function press(o, key) {
  await o.scrollIntoViewIfNeeded()
  actions.push({ key, box: await o.boundingBox(), name: (await o.innerText()).slice(0, 130) })
  await o.click()
  await p.mouse.move(1, 1)
}
async function store() {
  await writeFile(
    out + '/receipt.json',
    JSON.stringify({ BASE, errors, remote, actions, receipt, shots }, null, 2),
  )
}
try {
  await p.goto(BASE)
  await p.waitForSelector('.armillary .space-stage[data-ready]')
  assert.equal(await p.title(), 'Tracefold')
  await shot('cover', ['.armillary', '.home-intro', '.demo-link'])
  await press(el('.demo-link'), 'demo')
  await p.waitForSelector('.composer')
  await shot('question', [
    '.composer',
    '.composer textarea',
    '.inquiry-scope',
    ['run', b('Run investigation')],
  ])
  receipt.question = await el('#inquiry').inputValue()
  await press(b('Run investigation'), 'run')
  let states = []
  for (let i = 0; i < 90; i++) {
    const t = await p.evaluate(() => document.querySelector('.inquiry-progress')?.innerText)
    if (!t) break
    if (!states.length || states.at(-1) !== t) {
      states.push(t)
      if (states.length <= 2) await shot('work' + states.length, [], 40)
    }
    await wait(60)
  }
  await p.waitForSelector('.ownership-path')
  receipt.events = states
  receipt.answer = (await el('.answer h3').innerText()).replace(/\s+/g, ' ')
  assert.match(receipt.answer, /Skerry Holdings · Revenue · FY2025: USD 418,000,000/)
  receipt.chain = await p.locator('.ownership-path li').allInnerTexts()
  assert.equal(receipt.chain.length, 5)
  receipt.activity = await el('.activity').innerText()
  await shot('answer', [
    '.answer h3',
    '.proof-open',
    '.ownership-path',
    '.ownership-path li:last-child',
    '.activity',
    '.branches',
  ])
  await press(b('Replay steps'), 'replay')
  await p.waitForSelector('.replay-caption')
  await press(b('Pause'), 'pause')
  const slider = el('[aria-label="Recorded step"]')
  const n = Number(await slider.getAttribute('max'))
  receipt.steps = []
  for (let i = 0; i < n; i++) {
    if (i) await slider.press('ArrowRight')
    await slider.blur()
    receipt.steps.push(await el('.replay-caption').innerText())
    if ([1, 2, 3, 7, 10, 12, 14, n - 3, n - 2, n - 1].includes(i))
      await shot('step' + i, ['.activity', '.playback'], 240)
  }
  await press(b('Close replay'), 'close')
  await press(b('Explore evidence'), 'deck')
  await shot('stack0', ['.proof-view', '.proof-controls', '.proof-quote', 'dialog'])
  receipt.quotes = []
  for (let i = 0; i < 5; i++) {
    if (i) await press(b('Next evidence'), 'next' + i)
    if (i)
      await shot('stack' + i, ['.proof-view', '.proof-quote', 'dialog', '[aria-pressed=true].proof-sheet'])
    receipt.quotes.push(await el('.proof-quote').innerText())
  }
  assert.match(receipt.quotes[2], /100% of Dunlin Ports/)
  assert.match(receipt.quotes[4], /418/)
  await press(b('Open source'), 'original')
  await p.waitForSelector('dialog .highlighted')
  await shot('citation', ['dialog', '.highlighted'])
  receipt.original = await el('dialog .highlighted').innerText()
  await p.keyboard.press('Escape')
  const row = p.locator('.review-task').filter({ hasText: 'Skeptic' })
  await press(row.locator('summary'), 'skeptic')
  await shot('check', ['.activity', '.replay-case', '.review-task[open]'])
  receipt.withdrawal = await row.locator('.replay-case').innerText()
  await press(row.locator('.replay-case'), 'test')
  await p.waitForSelector('.run-switch')
  await shot('lost', ['.run-switch', '.answer h3', '.answer-meta', '.answer'])
  receipt.lost = await el('.answer').innerText()
  receipt.change = await el('.run-switch').innerText()
  assert.doesNotMatch(receipt.lost, /418,000,000/)
  assert.match(receipt.change, /5 → 0 citations/)
  await press(b('Original'), 'restore')
  await p.waitForSelector('.ownership-path')
  await shot('back', ['.run-switch', '.answer h3', '.ownership-path', '.answer-meta'])
  assert.equal(receipt.answer, (await el('.answer h3').innerText()).replace(/\s+/g, ' '))
  await store()
  await p.goto(BASE + '#/finance')
  await p.waitForSelector('.space-stage.trace[data-ready]')
  await shot('graph', ['.space-stage', '.space-point.core', '.graph-top'])
  await press(b('Layers'), 'layers')
  await p.waitForSelector('.layers[data-ready]')
  await shot('layers', ['.space-stage'])
  await p.goto(BASE + '#/portfolio')
  await p.waitForSelector('.space-stage.trace[data-ready]')
  const layers = b('Layers')
  await press(layers, 'portfolio')
  await p.waitForSelector('.layers[data-ready]')
  await shot('rich', ['.space-stage'])
  await p.goto(BASE + '#/portfolio/investigate')
  await press(b('Run investigation'), 'compare')
  await p.waitForSelector('.answer .growth')
  await shot('compare', ['.answer .growth', '.answer h3'])
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(BASE)
  await p.waitForSelector('.armillary .space-stage[data-ready]')
  await shot('phone')
  await p.goto(BASE + '#/tideglass/investigate')
  await p.waitForSelector('.ownership-path')
  await shot('phone-result')
  await press(b('Explore evidence'), 'mobile')
  await shot('phone-deck')
  await p.keyboard.press('Escape')
  await p.setViewportSize({ width: 320, height: 640 })
  await p.goto(BASE)
  await p.waitForSelector('.armillary .space-stage[data-ready]')
  await shot('narrow')
  assert.deepEqual(remote, [])
  assert.deepEqual(errors, [])
} finally {
  await store()
  console.log({ errors, remote })
  await browser.close()
}
