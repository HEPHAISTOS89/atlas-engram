// A 56 second, 120 bpm print-and-glass launch cut. One clock: integer frames.
// The demo case is fictional. All document panels, figures, tool events and
// spatial moves come from the running build; only the editorial layer is drawn.
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const dir = 'work/launch',
  fps = 60,
  W = 1920,
  H = 1080,
  total = fps * 56
const report = JSON.parse(await readFile(dir + '/take/receipt.json', 'utf8'))
const { receipt: r, actions, shots } = report
const validation = JSON.parse(await readFile(dir + '/moves/motion.json', 'utf8'))
assert.deepEqual([...report.errors, ...report.remote, ...validation.errors, ...validation.remote], [])
assert.equal(r.chain.length, 5)
assert.match(r.answer, /Skerry Holdings · Revenue · FY2025: USD 418,000,000/)
assert.match(r.original, /418 USD millions/)
assert.match(r.change, /5 → 0 citations/)
assert.match(r.lost, /Unknown/)
assert.match(r.withdrawal, /without Brand register/)
assert.equal(r.steps.length, 20)
assert.equal(r.steps[17].split('\n')[0], 'Independent ownership audit')
assert.equal(r.steps[10].split('\n')[0], 'Registry lookup')
assert.match(r.steps[1], /Local MiniLM/)
assert.match(r.steps[7], /Tideglass/)
assert.match(r.steps[12], /Skerry Holdings/)
assert.equal(r.steps[3].split('\n')[0], 'Archivist')
assert.ok(r.steps[3].includes('6 of 7'))
assert.deepEqual(
  [validation.stats.layer.frames, validation.stats.terrain.frames, validation.stats.deck.frames],
  [240, 240, 96],
)
const logo = await loadImage(
  await readFile('public/mark.svg', 'utf8').then((t) =>
    Buffer.from(t.replace('<svg ', '<svg width="640" height="640" ')),
  ),
)
for (const face of ['Plate', 'Emphasis', 'Label', 'Letters'])
  assert.ok(GlobalFonts.registerFromPath('work/screen/atlas/' + face + '.ttf', face))
const board = createCanvas(W, H),
  g = board.getContext('2d')
const ink = '#0d2520',
  deep = '#042721',
  green = '#006652',
  white = '#fff',
  cool = '#e7f0eb',
  jade = '#85f5cb',
  stone = '#566b62'
const cache = new Map()
async function still(name) {
  if (!cache.has(name)) {
    if (cache.size > 6) cache.delete(cache.keys().next().value)
    const img = await loadImage(dir + '/take/' + name + '.png')
    assert.equal(img.width, shots[name].w * 2)
    cache.set(name, img)
  }
  return cache.get(name)
}
async function move(name, k) {
  return loadImage(dir + '/moves/' + name + k + '.jpg')
}
const clamp = (x) => Math.max(0, Math.min(1, x)),
  mix = (a, b, t) => a + (b - a) * t
const cubic = (t) => t * t * (3 - 2 * t)
const out = (t) => 1 - (1 - clamp(t)) ** 4
const smooth = (t) => cubic(clamp(t))
const sine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t))
const TAU = Math.PI * 2
let frame = 0,
  sec = 0,
  anchor = '',
  boxes = [],
  targets = []
function rect(x, y, w, h, c, rad = 0) {
  g.fillStyle = c
  if (!rad) g.fillRect(x, y, w, h)
  else {
    g.beginPath()
    g.roundRect(x, y, w, h, rad)
    g.fill()
  }
}
function circle(x, y, r, c) {
  g.fillStyle = c
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.fill()
}
function line(x, y, a, b, col, size = 1) {
  g.strokeStyle = col
  g.lineWidth = size
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(a, b)
  g.stroke()
}
function save(fn) {
  g.save()
  fn()
  g.restore()
}
function alpha(a, fn) {
  if (a > 0)
    save(() => {
      g.globalAlpha *= clamp(a)
      fn()
    })
}
function background(c) {
  rect(0, 0, W, H, c)
}
function font(face, size, track = -0.036) {
  g.font = size + 'px "' + face + '"'
  g.letterSpacing = (track * size).toFixed(2) + 'px'
}
function text(s, x, y, size, color = ink, face = 'Plate', align = 'left', track = -0.036, maxW = 1680) {
  font(face, size, track)
  g.textBaseline = 'alphabetic'
  g.textAlign = align
  const m = g.measureText(s)
  const w = m.width
  const a = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
  const b = y - (m.actualBoundingBoxAscent || size * 0.75)
  const bottom = y + (m.actualBoundingBoxDescent || 0)
  const check = w <= maxW + 2 && a >= 46 && b >= 39 && a + w <= W - 46 && bottom <= H - 35
  if (g.globalAlpha > 0.15)
    boxes.push({
      s,
      ok: check,
      left: Math.round(a),
      right: Math.round(a + w),
      top: Math.round(b),
      bottom: Math.round(bottom),
    })
  g.fillStyle = color
  g.fillText(s, x, y)
}
function words(s, x, y, size, delay, opt = {}) {
  const { face = 'Plate', color = ink, align = 'left', track = -0.045, d = 0.48, dy = 36, max = 1630 } = opt
  const k = out(sec - delay > 0 ? (sec - delay) / d : 0)
  alpha(k, () => text(s, x, y + dy * (1 - k), size, color, face, align, track, max))
}
function title(s, x, y, delay, color = green) {
  const k = out((sec - delay) / 0.46)
  alpha(k, () => {
    rect(x, y - 13, 43 * k, 3, color)
    text(s, x + 64, y, 25, color, 'Label', 'left', 0.015, 1150)
  })
}
function stamp(x, y, w = 340, light = false) {
  const sz = w * 0.203
  if (!light) g.drawImage(logo, x, y - sz * 0.83, sz, sz)
  else {
    save(() => {
      g.translate(x, y - sz * 0.83)
      g.scale(sz / 44, sz / 44)
      for (const [pts, col] of [
        [
          [
            [2, 6],
            [42, 6],
            [32, 16],
            [2, 16],
          ],
          white,
        ],
        [
          [
            [17, 16],
            [30, 3],
            [30, 16],
            [17, 29],
          ],
          '#b1ecd9',
        ],
        [
          [
            [14, 22],
            [27, 9],
            [27, 33],
            [14, 43],
          ],
          '#f3fffb',
        ],
        [
          [
            [14, 22],
            [27, 9],
            [27, 17],
            [14, 30],
          ],
          '#35c799',
        ],
      ]) {
        g.beginPath()
        pts.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)))
        g.closePath()
        g.fillStyle = col
        g.fill()
      }
    })
  }
  text('Tracefold', x + sz * 1.08, y, w * 0.188, light ? white : ink, 'Letters', 'left', -0.064)
}
// Contours are a print motif. Only the WebGL captures represent actual data.
function field(t, strength = 1) {
  background(deep)
  const a = g.createRadialGradient(1510, 1030, 50, 1140, 1020, 1430)
  a.addColorStop(0, '#126950')
  a.addColorStop(1, deep)
  rect(0, 0, W, H, a)
  alpha(strength, () => {
    for (let i = 0; i < 58; i++) {
      g.strokeStyle = 'rgba(163,234,199,' + (0.055 + 0.097 * (i % 7 === 0 ? 1 : 0)) + ')'
      g.lineWidth = i % 7 === 0 ? 1.55 : 1.05
      const v = i / 57
      g.beginPath()
      for (let j = 0; j <= 120; j++) {
        let x = 16 * j
        let y =
          805 +
          i * 7 +
          Math.cos(x * 0.0032 + t * 0.51 + v * 0.82) * 62 +
          Math.sin(x * 0.0039 - t * 0.38 + v * 1.68) * 49
        y -= (1 - v) * 168 * Math.exp(-(((x - 1660 - 73 * Math.sin(t * 0.51)) / 433) ** 2))
        if (j) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.stroke()
    }
  })
}
function beam(t, drop = false, y = 787) {
  const k = out(t / 0.72)
  const x0 = 458,
    gap = 251
  const gapTime = drop ? smooth((t - 0.36) / 0.35) : 0
  for (let i = 0; i < 4; i++) {
    const a = x0 + gap * i
    const x = a + gap
    const phase = clamp(k * 4 - i)
    let left = a,
      right = a + (x - a) * phase
    if (i === 0) right -= gapTime * 215
    if (right > left) line(left, y, right, y, '#acd9c0', 2)
  }
  for (let i = 0; i < 5; i++) {
    const z = out((t - i * 0.067) / 0.6),
      x = x0 + gap * i
    alpha(z, () => {
      const lost = i === 0 ? gapTime : 0
      const j = y + 45 * lost
      circle(x, j, 17 * z, lost > 0.5 ? '#ffd3a8' : jade)
      circle(x, j, 14 * z, deep)
      circle(x, j, 8 * z, lost > 0.5 ? '#ffd3a8' : white)
      if (lost > 0.1) {
        line(x - 7, j - 7, x + 7, j + 7, deep, 2.5)
        line(x + 7, j - 7, x - 7, j + 7, deep, 2.5)
      }
    })
  }
}
function softBox(x, y, w, h, rad = 26, fill = '#fff') {
  g.save()
  g.shadowColor = 'rgba(2,28,24,.15)'
  g.shadowOffsetY = 24
  g.shadowBlur = 60
  rect(x, y, w, h, fill, rad)
  g.restore()
}
function crop(img, source, x, y, w, radius = 22, shadow = true) {
  const [a, b, c, d] = source
  const h = (w * d) / c
  assert.ok(
    a >= 0 && b >= 0 && a + c <= img.width / 2 + 1 && b + d <= img.height / 2 + 1,
    JSON.stringify({ source, frame }),
  )
  if (shadow) softBox(x, y, w, h, radius)
  save(() => {
    g.beginPath()
    g.roundRect(x, y, w, h, radius)
    g.clip()
    g.drawImage(img, a * 2, b * 2, c * 2, d * 2, x, y, w, h)
  })
  return { x, y, w, h, a, b, scale: w / c }
}
function lens(img, source, cx, cy, w, rad, shadow = true) {
  return crop(img, source, cx - w / 2, cy - ((w / 2) * source[3]) / source[2], w, rad, shadow)
}
function dotCursor(x, y, z = 1) {
  save(() => {
    g.translate(x, y)
    g.scale(z, z)
    g.shadowColor = '#0a332a4d'
    g.shadowOffsetY = 4
    g.shadowBlur = 9
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(5, 48)
    g.lineTo(18, 34)
    g.lineTo(29, 55)
    g.lineTo(39, 50)
    g.lineTo(27, 30)
    g.lineTo(46, 28)
    g.closePath()
    g.fillStyle = '#0d1e1b'
    g.strokeStyle = white
    g.lineWidth = 4
    g.lineJoin = 'round'
    g.fill()
    g.stroke()
  })
}
function aim(view, name, at, offsetX = 230, offsetY = 110, px = 0.62, py = 0.65) {
  const box = actions.find((x) => x.key === name).box
  const x = view.x + (box.x - view.a + box.width * px) * view.scale
  const y = view.y + (box.y - view.b + box.height * py) * view.scale
  const k = smooth((sec - at + 0.82) / 0.68)
  const delta = sec - at
  const s = smooth((delta + 0.075) / 0.08) - smooth(delta / 0.1)
  alpha(smooth((delta + 0.88) / 0.19) * (1 - smooth((delta - 0.015) / 0.29)), () => {
    if (delta >= 0 && delta < 0.33) {
      g.lineWidth = 3
      g.strokeStyle = 'rgba(0,135,101,' + (0.8 - delta * 2.35) + ')'
      g.beginPath()
      g.arc(x, y, 15 + delta * 104, 0, TAU)
      g.stroke()
    }
    dotCursor(x + (1 - k) * offsetX, y + (1 - k) * offsetY - 29 * Math.sin(k * Math.PI), 0.91 - s * 0.15)
  })
  if (Math.abs(delta) < 0.01) targets.push({ name, x: Math.round(x), y: Math.round(y) })
}
// Physical page edge: incoming and outgoing plates are masked separately.
// Nothing jumps behind a partially opaque panel on the cut itself.
const fold = createCanvas(W, H),
  fg = fold.getContext('2d')
const turns = [4, 12, 21, 33, 46, 52].map((x) => x * fps)
let saved = -1
async function composite(f) {
  const cut = turns.find((n) => Math.abs(n - f) < 15)
  if (!cut) return sequence(f)
  const other = f < cut ? cut : cut - 1
  if (saved !== other) {
    await sequence(other)
    fg.drawImage(board, 0, 0)
    saved = other
  }
  boxes = []
  targets = []
  await sequence(f)
  const t = smooth((f - cut + 15) / 30),
    x = mix(-8, W + 650, t)
  save(() => {
    const end = f < cut ? 0 : W
    g.beginPath()
    g.moveTo(end, 0)
    g.lineTo(x, 0)
    g.lineTo(x - 430, H)
    g.lineTo(end, H)
    g.closePath()
    g.clip()
    g.drawImage(fold, 0, 0)
  })
  for (const [offset, w, color] of [
    [0, 193, '#a2ecd2'],
    [-38, 155, '#075140'],
    [-142, 51, '#f6faf7'],
  ]) {
    const l = x + offset
    g.beginPath()
    g.moveTo(l, 0)
    g.lineTo(l - w, 0)
    g.lineTo(l - w - 430, H)
    g.lineTo(l - 430, H)
    g.closePath()
    g.fillStyle = color
    g.fill()
  }
}
function pathLight(vw, age) {
  // A pointer follows the actual five left-hand stops, after computation.
  const u = sine(age / 2.08),
    x = vw.x + (116 - vw.a) * vw.scale
  const y = vw.y + (505 - vw.b + 239 * u) * vw.scale
  alpha(smooth(age / 0.32) * (1 - smooth((age - 2.1) / 0.4)), () => {
    const pulse = 0.5 + 0.5 * Math.cos(u * 8 * Math.PI)
    circle(x, y, 12 + 11 * pulse, '#119e7933')
    circle(x, y, 6 + 1.6 * pulse, '#018d69')
  })
}
function standing(x, y = 990, light = false) {
  const c = light ? '#aed1c5' : stone
  text('Tideglass   /   Fictional case', x, y, 22, c, 'Label', 'left', 0.006)
}
async function sequence(f) {
  frame = f
  sec = f / fps
  g.globalAlpha = 1
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  const t = sec
  if (t < 4) {
    anchor = 'hook'
    field(t, 1.0)
    stamp(116, 110, 226, true)
    text('Fictional case  /  FY2025', 1800, 108, 25, '#c7e6da', 'Label', 'right', 0.008)
    if (t < 2) {
      const k = smooth((t - 1.82) / 0.24)
      alpha(1 - k, () => {
        text('Reported revenue', 960, 357 - 22 * k, 54, '#c8eddd', 'Label', 'center', -0.027)
        const amount = '$418,000,000'
        font('Plate', 225, -0.039)
        const width = g.measureText(amount).width
        let a = 960 - width / 2 - 4
        for (let i = 0; i < amount.length; i++) {
          const ch = amount[i]
          const u = 0.83 + 0.17 * out((t + 0.06 - i * 0.009) / 0.52)
          alpha(u, () => text(ch, a, 618 + 153 * (1 - u) - 32 * k, 225, white, 'Plate', 'left', -0.039))
          font('Plate', 225, -0.039)
          a += g.measureText(ch).width + (i === 0 ? 8 : 0)
        }
      })
    } else {
      words('Can you', 734, 557, 144, 1.91, { align: 'center', color: white })
      words('prove it?', 1228, 557, 144, 1.99, { align: 'center', color: jade, face: 'Emphasis' })
    }
    beam(t, false, 750)
  } else if (t < 8) {
    anchor = 'intro'
    background(white)
    const d = t - 4,
      k = out(d / 0.89)
    const img = await move('terrain', f - 240)
    const w = 1002 + 24 * k
    g.drawImage(
      img,
      862 + 70 * (1 - k),
      545 - (w * img.height) / (2 * img.width),
      w,
      (w * img.height) / img.width,
    )
    alpha(k, () => stamp(112, 336 + 58 * (1 - k), 522))
    words('Ask your', 113, 542, 100, 4.24, { max: 734 })
    words('documents.', 113, 642, 100, 4.34, { max: 734 })
    words('See the evidence.', 114, 756, 65, 4.62, { color: green, face: 'Emphasis', max: 747 })
  } else if (t < 12) {
    anchor = 'question'
    background(cool)
    const k = sine((t - 8.06) / 1.12)
    title('Tideglass   /   Fictional case', 155, 153, 8.93)
    words('One question. Seven documents.', 153, 308, 102, 9.02)
    const x = mix(1442 + 52 * (t - 8), 1595 + 36 * smooth((t - 8) / 4), k)
    const vw = lens(
      await still('question'),
      [74 * k, 125 * k, mix(1440, 862, k), mix(926, 226, k)],
      960,
      542 + 104 * k,
      x,
      27,
    )
    aim(vw, 'run', 11.75, -235, 102)
  } else if (t < 17) {
    anchor = 'agents'
    field(t, 0.47)
    const n = t < 13.85 ? 0 : t < 15.35 ? 1 : 2
    const start = [12, 13.85, 15.35][n]
    const progress = out((t - start) / 0.44)
    title('Investigation replay   /   20 steps', 133, 286, 11.94, jade)
    const labels = ['Search', 'Connect', 'Verify']
    for (let i = 0; i < 3; i++) {
      const col = i === n ? white : i < n ? '#83c5ab' : '#73978c'
      const y = 460 + i * 140
      text('0' + (i + 1), 137, y - 27, 28, i === n ? jade : col, 'Label', 'left', 0.02)
      text(labels[i], 232 + (i === n ? 9 * progress : 0), y, 115, col, i === n ? 'Emphasis' : 'Plate')
      if (i === n) line(136, y - 4, 136 + 47 * progress, y - 4, jade, 3)
    }
    const cursor = out((t - 13.78) / 0.5) + out((t - 15.28) / 0.5)
    const fixed = 433 + 140 * cursor,
      hover = Math.sin(t * 4) ** 2
    circle(101, fixed, 15 + 4 * hover, 'rgba(155,255,204,.12)')
    circle(101, fixed, 6, jade)
    const id = ['step1', t < 14.65 ? 'step7' : 'step12', 'step17'][n]
    const pic = await still(id)
    const w = 817 + 14 * smooth((t - 12) / 5)
    const vw = lens(pic, [1016, 123, 417, 424], 1341, 542 + 28 * (1 - out((t - 12) / 0.7)), w, 27)
    const edge = vw.y + 93 * vw.scale
    rect(vw.x + 4, edge, 5, 98 * vw.scale * (0.15 + 0.85 * progress), jade, 2)
    standing(135, 966, true)
  } else if (t < 21) {
    anchor = 'answer'
    background('#e5edea')
    const k = sine((t - 17.04) / 0.96)
    const w = 1620 - 46 * smooth((t - 17) / 4)
    const vw = lens(
      await still('answer'),
      [74 * k, 330 * k, mix(1440, 862, k), mix(926, 472, k)],
      960,
      540,
      mix(1452 + 56 * (t - 17), w, k),
      28,
    )
    pathLight(vw, t - 17.82)
    aim(vw, 'deck', 20.75, -281, 181, 0.54, 0.8)
  } else if (t < 30) {
    anchor = 'deck'
    field(t, 0.55)
    const clicks = [22.65, 24.45, 26.25, 28.05]
    const n = clicks.filter((q) => t >= q).length
    const age = n ? Math.round((t - clicks[n - 1]) * fps) : 100
    const w = 1455 + 49 * clamp((t - 21) / 9)
    const x = 960 - w / 2,
      y = 539 - (w * 590) / 1884 + 70 * (1 - out((t - 21) / 0.56))
    let vw = { x, y, w, h: (w * 590) / 942, a: 249, b: 168, scale: w / 942 }
    if (n && age < 24) {
      const pic = await move('deck' + n + '-', age)
      softBox(x, y, w, vw.h, 23)
      save(() => {
        g.beginPath()
        g.roundRect(x, y, w, vw.h, 23)
        g.clip()
        g.drawImage(pic, x, y, w, vw.h)
      })
    } else vw = crop(await still('stack' + n), [249, 168, 942, 590], x, y, w, 23)
    if (n < 4) aim(vw, 'next' + (n + 1), clicks[n], n ? 27 : -197, n ? 23 : 101, 0.5, 0.52)
    if (n > 0 && age < 19) aim(vw, 'next' + n, clicks[n - 1], 0, 0, 0.5, 0.52)
    if (n === 4) aim(vw, 'original', 29.85, 254, 33)
  } else if (t < 33) {
    anchor = 'original'
    background('#e8f0ec')
    title('Skerry Holdings   /   FY2025', 119, 304, 29.97)
    words('The exact', 117, 488, 112, 30.01, { max: 690 })
    words('source row.', 117, 603, 112, 30.12, { face: 'Emphasis', color: green, max: 700 })
    words('418 × $1 million', 118, 739, 45, 30.41, { face: 'Label', track: -0.025 })
    const k = out((t - 30) / 0.55)
    const vw = lens(
      await still('citation'),
      [375, 64, 690, 551],
      1282 + 50 * (1 - k),
      532,
      988 + 34 * k + 22 * (t - 30),
      24,
    )
    const y = vw.y + (341 - 64) * vw.scale
    const underline = smooth((t - 30.54) / 0.66)
    if (underline) {
      const x = vw.x + 43 * vw.scale,
        base = y + 88 * vw.scale
      line(x, base, x + 106 * vw.scale * underline, base, green, 2.5)
    }
    standing(122)
  } else if (t < 36) {
    anchor = 'break'
    field(t, 0.85)
    stamp(116, 110, 226, true)
    words('What if one source', 960, 444, 131, 32.95, { align: 'center', color: white })
    words('disappears?', 960, 592, 145, 33.13, { align: 'center', face: 'Emphasis', color: jade })
    beam(t - 33, true, 751)
  } else if (t < 39) {
    anchor = 'challenge'
    background('#ecf3ef')
    title('Countercheck   /   Skeptic', 121, 300, 35.98)
    words('Remove the', 116, 491, 105, 36.04, { max: 738 })
    words('brand register.', 116, 606, 105, 36.14, { face: 'Emphasis', color: green, max: 721 })
    words('It connects the name to the company.', 120, 736, 34, 36.33, {
      face: 'Label',
      track: -0.018,
      max: 747,
    })
    const k = out((t - 36) / 0.55)
    const vw = lens(
      await still('check'),
      [1017, 394, 415, 321],
      1361,
      540 + 57 * (1 - k),
      845 + 15 * smooth((t - 36) / 3),
      24,
    )
    aim(vw, 'test', 38.78, 200, 113)
    standing(120)
  } else if (t < 42) {
    anchor = 'withdrawal'
    background('#f4efea')
    title('Without the brand register', 148, 159, 38.96, '#914731')
    words('No proof. No number.', 146, 326, 115, 39.02, { max: 1520 })
    const k = out((t - 39) / 0.58)
    const vw = lens(
      await still('lost'),
      [75, 367, 858, 218],
      960,
      661 + 52 * (1 - k),
      1630 - 13 * smooth((t - 39) / 3),
      27,
    )
    aim(vw, 'restore', 41.82, 203, 147)
  } else if (t < 46) {
    anchor = 'restore'
    background('#e3efe9')
    title('Original evidence restored', 148, 150, 41.97)
    words('Five citations. One answer.', 144, 310, 107, 42.03, { max: 1670 })
    const k = out((t - 42) / 0.6)
    const glide = sine((t - 42.76) / 1.28)
    const vw = lens(
      await still('back'),
      [75, 367 + 86 * glide, 858, 241 + 227 * glide],
      960,
      655 + 29 * glide + 45 * (1 - k),
      mix(1620, 1230, glide),
      26,
    )
  } else if (t < 50) {
    anchor = 'graph'
    background('#f6f8f7')
    const k = out((t - 46) / 0.56)
    const img = await move('layer', f - 2760)
    const w = 1310 - 51 * smooth((t - 46) / 4)
    const h = (w * img.height) / img.width,
      x = 1876 - w + 70 * (1 - k),
      y = 539 - h / 2
    save(() => {
      g.beginPath()
      g.roundRect(x, y, w, h, 26)
      g.clip()
      g.drawImage(img, x, y, w, h)
    })
    title('Another case   /   R&D', 92, 274, 45.99)
    words('Trace a', 89, 448, 97, 46.02, { max: 483 })
    words('calculation', 89, 550, 97, 46.13, { max: 516 })
    words('in 3D.', 89, 652, 105, 46.22, { face: 'Emphasis', color: green, max: 490 })
    words('From filings to findings.', 93, 781, 33, 46.45, { face: 'Label', track: -0.019, max: 478 })
  } else if (t < 52) {
    anchor = 'product'
    background('#deebe5')
    const k = out((t - 50) / 0.66)
    lens(await still('cover'), [0, 0, 1440, 926], 960, 542, 1660 - 165 * k, 26)
  } else {
    anchor = 'signoff'
    field(t, 0.84)
    const k = out((t - 52) / 0.73)
    alpha(k, () => stamp(472, 545 + 34 * (1 - k), 1000, true))
    beam(t - 52.77, false, 838)
    words('Answers you can trace.', 960, 703, 66, 52.51, {
      align: 'center',
      face: 'Plate',
      color: '#dcf7ec',
      track: -0.02,
    })
  }
}

const preview = process.argv.includes('--preview')
const samples = [
  0, 0.25, 1, 2.04, 2.85, 3.95, 4, 4.2, 5.83, 7.65, 8.16, 8.97, 10, 11.73, 12, 12.1, 13, 14.7, 16.7, 17.21,
  17.55, 18.6, 20.66, 21.16, 22.44, 22.86, 23.69, 25.99, 26.65, 28.01, 28.64, 29.78, 31.55, 32.97, 33.35,
  34.88, 35.8, 36.21, 38.74, 39.24, 41.79, 42.3, 43.38, 45.45, 46.17, 47.5, 49.96, 50.9, 51.96, 52.3, 54.04,
  55.98,
].map((s) => Math.round(s * fps))
const ff = preview
  ? null
  : spawn(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'rawvideo',
        '-pixel_format',
        'rgba',
        '-s',
        '1920x1080',
        '-r',
        '60',
        '-i',
        'pipe:0',
        '-i',
        dir + '/score.wav',
        '-vf',
        'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
        '-c:v',
        'libx264',
        '-crf',
        '15',
        '-preset',
        'fast',
        '-threads',
        '6',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-c:a',
        'aac',
        '-b:a',
        '256k',
        '-ar',
        '48000',
        '-movflags',
        '+faststart',
        '-metadata',
        'title=Tracefold — Answers you can trace',
        '-metadata',
        'comment=Edited product capture; fictional Tideglass case; original score.',
        dir + '/Tracefold.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
const done = ff ? once(ff, 'exit') : null
await mkdir(dir + '/preview', { recursive: true })
const records = []
for (const n of preview ? samples : Array.from({ length: total }, (_, i) => i)) {
  boxes = []
  targets = []
  if (n % 45 === 0) global.gc?.()
  await composite(n)
  if (preview) {
    await writeFile(dir + '/preview/' + ('0000' + n).slice(-4) + '.png', board.toBuffer('image/png'))
  } else {
    if (!ff.stdin.write(Buffer.from(g.getImageData(0, 0, W, H).data.buffer))) await once(ff.stdin, 'drain')
    if (n % 300 === 0) console.log(n, anchor)
  }
  const bad = boxes.filter((b) => !b.ok)
  records.push({ n, anchor, labels: boxes.length, bad, targets })
}
if (ff) {
  ff.stdin.end()
  assert.equal((await done)[0], 0)
}
await writeFile(dir + '/' + (preview ? 'proof' : 'render') + '.json', JSON.stringify(records))
console.log(
  'frames',
  records.length,
  'title bounds',
  JSON.stringify(records.filter((x) => x.bad.length).slice(0, 3)),
)
