// One frame of the film always contains a screenshot of the running application.
// The only post effects are the frame, crop, chapter copy, pointer & transitions.
import { chromium } from 'playwright'
import { mkdir, writeFile } from 'node:fs/promises'
const ports = { atlas: 4311 }
export const setup = { atlas: [75, 40] }
const ease = (t) => t * t * (3 - 2 * t)
const sleep = (t) => new Promise((y) => setTimeout(y, t))
export async function film(id, shoot, duration) {
  const draft = !!process.env.DRAFT
  const [bar, normalLength] = setup[id],
    length = duration || normalLength,
    width = +(process.env.WIDTH || 1440),
    height = (width * 9) / 16
  const dir = 'work/screen/' + id + '/' + (duration ? 'reading-' : '') + (draft ? 'rough' : 'take')
  await mkdir(dir, { recursive: true })
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [
      '--enable-gpu',
      '--enable-unsafe-swiftshader',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
    ],
  })
  const port = process.env.PORT || ports[id]
  let realtime = false,
    visit = 0,
    page,
    cdp,
    i = 0,
    last = Date.now(),
    x = -120,
    y = -120,
    start = -100,
    held = false,
    prev = -1
  const frames = [],
    actions = [],
    errors = []
  const meta = () =>
    writeFile(
      dir + '/frames.json',
      JSON.stringify({ width, height, bar, length, frames, actions, errors }, null, 0),
    )
  const snap = async (n) => {
    const { data } = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: draft ? 88 : 96,
      optimizeForSpeed: true,
      fromSurface: true,
    })
    await writeFile(dir + '/' + n + '.jpg', Buffer.from(data, 'base64'))
    prev = n
  }
  const tick = async (t) => {
    if (t <= 0) return
    if (realtime) {
      await sleep(t)
      return
    }
    await page.clock.runFor(t)
    await page.evaluate((ms) => {
      window.clipT = (window.clipT || 0) + ms
      for (const a of document.getAnimations()) {
        if (a.playState === 'finished' || a.playState === 'idle') continue
        if (!('clipStart' in a)) {
          a.clipStart = window.clipT
          a.pause()
        }
        const end = a.effect?.getComputedTiming().endTime
        const elapsed = window.clipT - a.clipStart
        if (Number.isFinite(end) && elapsed >= end) {
          try {
            a.finish()
          } catch {}
        } else a.currentTime = elapsed
      }
    }, t)
  }
  const info = (...msg) => console.log((i / bar).toFixed(2), ...msg)
  const maySnap = () =>
    !draft || i % Math.round(bar / 4) === 0 || prev === -1 || i === start || i === start + 4
  const f = async () => {
    if (i % bar === 0) {
      info('bar', Math.floor((Date.now() - last) / 100) / 10 + 's')
      last = Date.now()
      await meta()
    }
    await tick(Math.round((1000 * (i + 1)) / 30) - Math.round((1000 * i) / 30))
    if (maySnap()) await snap(i)
    frames[i] = { img: prev, x: +x.toFixed(1), y: +y.toFixed(1), click: i - start, held }
    i++
  }
  const end = (t) => Math.round(bar * t)
  const to = async (t) => {
    while (i < end(t)) await f()
  }
  const location = (sel) =>
    Array.isArray(sel) ? null : typeof sel === 'string' ? page.locator(sel).first() : sel
  const point = async (sel, rx = 0.5, ry = 0.5) => {
    if (Array.isArray(sel)) return sel
    const el = location(sel)
    if (!(await el.count())) throw Error('Missing ' + sel + ' at ' + i / bar)
    const b = await el.boundingBox()
    if (!b || b.width < 1 || b.height < 1) throw Error('Not visible ' + sel)
    const pt = [b.x + b.width * rx, b.y + b.height * ry]
    if (pt[1] >= height || pt[1] < 0 || pt[0] < 0 || pt[0] >= width)
      throw Error('Outside ' + sel + ' ' + pt)
    return pt
  }
  const move = async (t, sel, d = 0.31, rx = 0.5, ry = 0.5) => {
    const before = Math.max(i, end(t - d))
    while (i < before) await f()
    const [u, v] = await point(sel, rx, ry)
    const a = x < 0 ? Math.min(width + 25, u + 190) : x,
      b = y < 0 ? height + 35 : y
    const count = end(t) - i
    if (count < 0) throw Error('Missed cue at ' + t + ' (now ' + i / bar + ')')
    for (let j = 1; j <= count; j++) {
      const z = ease(j / count)
      x = a + (u - a) * z
      y = b + (v - b) * z + Math.sin(z * Math.PI) * Math.min(Math.abs(u - a) * 0.07, 36)
      await page.mouse.move(x, y)
      await f()
    }
    x = u
    y = v
    await page.mouse.move(x, y)
  }
  const click = async (t, sel, d = 0.31, rx = 0.5, ry = 0.5) => {
    await move(t, sel, d, rx, ry)
    const desc = await page.evaluate(
      ([x, y]) => {
        const el = document.elementFromPoint(x, y)
        const root = el?.closest('button,a,[role="button"],input,select') ?? el
        return [
          root?.tagName,
          root?.getAttribute('aria-label') ||
            root?.getAttribute('title') ||
            root?.innerText?.slice(0, 80) ||
            root?.className?.baseVal ||
            '',
        ]
      },
      [x, y],
    )
    if (
      !Array.isArray(sel) &&
      !(await location(sel).evaluate(
        (el, [x, y]) =>
          el.contains(document.elementFromPoint(x, y)) || document.elementFromPoint(x, y)?.contains(el),
        [x, y],
      ))
    )
      throw Error('Obscured ' + sel + ' by ' + desc)
    info('click', desc)
    actions.push([i, 'click', desc])
    start = i
    held = true
    await page.mouse.down()
    await f()
    await f()
    await page.mouse.up()
    held = false
    await f()
  }
  const drag = async (t, from, target, dt, d = 0.27) => {
    await move(t, from, d)
    start = i
    held = true
    await page.mouse.down()
    await f()
    await move(t + dt, target, dt)
    await page.mouse.up()
    held = false
    actions.push([i, 'drag', target])
  }
  const key = async (t, key) => {
    await to(t)
    await page.keyboard.press(key)
    actions.push([i, 'key', key])
  }
  const hide = async () => {
    x = -100
    y = -100
    await page.mouse.move(0, 0)
  }
  const activate = async (next) => {
    page = next
    cdp = await page.context().newCDPSession(page)
    await page.bringToFront()
    await hide()
    start = -100
    prev = -1
    await tick(67)
    await sleep(30)
    actions.push([i, 'switch', page.url()])
  }
  const open = async (path = '', delay = 1000, live = false) => {
    realtime = live
    const retain = false
    if (page && !retain) await page.close()
    page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: draft ? 1 : 1.5 })
    page.setDefaultTimeout(12500)
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message.slice(0, 160))
    })
    page.on('console', (m) => {
      if (m.type() === 'error') {
        errors.push(m.text().slice(0, 180))
        info('error', errors.at(-1))
      }
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:' + port + '/'))
        errors.push('External ' + r.url().slice(0, 120))
    })
    cdp = await page.context().newCDPSession(page)
    const time = new Date()
    const when = new Date(+time + 1500)
    if (!live) {
      await page.clock.install({ time })
      await page.clock.pauseAt(when)
    }
    await page.goto('http://127.0.0.1:' + port + '/' + path, { waitUntil: 'load', timeout: 21000 })
    await sleep(400)
    await page.evaluate(() => document.fonts.ready)
    for (let j = 0; j < delay; j += 100) {
      await tick(100)
      if (j < 500) await sleep(22)
    }
    await hide()
    start = -100
    prev = -1
    visit++
    actions.push([i, 'open', path])
    return page
  }
  const title = (tag = '') =>
    page
      .evaluate(() =>
        [...document.querySelectorAll('button,a,[role="button"],input,select')]
          .filter((e) => e.getBoundingClientRect().width)
          .slice(0, 65)
          .map((el) => [
            el.innerText?.slice(0, 32) || el.ariaLabel || el.title,
            el.className?.baseVal || el.className,
            Math.floor(el.getBoundingClientRect().top),
          ]),
      )
      .then((l) => info(tag, JSON.stringify(l).slice(0, 2800)))
  const check = async (label) => {
    await page.screenshot({ path: dir + '/' + label + '.jpg', type: 'jpeg', quality: 92, timeout: 12000 })
    await title(label)
  }
  try {
    await shoot({
      open,
      activate,
      get page() {
        return page
      },
      to,
      move,
      click,
      drag,
      hide,
      key,
      tick,
      check,
      point,
      title,
      sleep,
      index: () => i,
    })
    await to(length - 1)
    await meta()
    if (errors.length) throw Error('Capture had application errors: ' + errors.join(' / '))
    info('Captured', visit, 'visits')
  } catch (e) {
    console.error(e)
    if (page && !page.isClosed()) await check('block').catch(() => {})
    await meta()
    process.exitCode = 1
  } finally {
    await browser.close()
  }
}
