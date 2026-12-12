// Original lens moves on production captures, not a fabricated UI.
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const draft = !!process.env.DRAFT
const base = 'work/screen/atlas'
const dir = base + '/' + (draft ? 'rough' : 'take')
const sheet = JSON.parse(await readFile(dir + '/frames.json', 'utf8'))
const { width, height, bar: B, length: bars, frames, errors } = sheet
assert.equal(width, 1440)
assert.equal(B, 75)
assert.equal(bars, 40)
assert.equal(errors.length, 0)
assert.equal(frames.length, 39 * B)
const W = 1920,
  H = 1080,
  L = 928
const canvas = createCanvas(W, H),
  g = canvas.getContext('2d')
for (const name of ['Plate', 'Emphasis', 'Label', 'Letters']) {
  if (!GlobalFonts.registerFromPath(base + '/' + name + '.ttf', name))
    throw Error('Run type.py for ' + name)
}
const paper = '#f7f7f1',
  ink = '#111e2c',
  blue = '#1646a7',
  gilt = '#e4bd71'
const clamp = (t, min = 0, max = 1) => Math.max(min, Math.min(max, t))
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const mix = (x, y, t) => x + (y - x) * clamp(t)
function rect(x, y, w, h, c) {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}
function text(s, x, y, size, face, c, opts = {}) {
  g.save()
  g.font = size + 'px "' + face + '"'
  g.textAlign = opts.align || 'left'
  g.fillStyle = c
  g.letterSpacing = (opts.spacing || 0) + 'px'
  if (opts.max && g.measureText(s).width > opts.max)
    throw Error('Copy overrun: ' + s + ' ' + g.measureText(s).width)
  g.fillText(s, x, y)
  g.restore()
}
const shots = [
  // start, chapter, display caption, source, camera path [center x, center y, zoom]
  [
    2,
    'ARCHIVE',
    'Ten public documents. 21,752 points.',
    'Full reports + transcript',
    [
      [2, 718, 418, 1],
      [2.47, 720, 455, 1],
      [3.32, 490, 410, 1.49],
      [4.24, 500, 383, 1.46],
    ],
  ],
  [
    4.24,
    'ARCHIVE',
    'Hide the passages. Keep the evidence links.',
    'Fields + sources',
    [
      [4.24, 500, 383, 1.46],
      [5.3, 498, 425, 1.45],
      [5.96, 720, 453, 1],
    ],
  ],
  [
    6,
    'INVESTIGATION',
    'Did R&D spending grow faster than revenue?',
    'FY2020–25  /  3 issuers',
    [
      [6, 474, 345, 1.51],
      [7, 498, 374, 1.43],
      [7.65, 708, 434, 1.02],
      [8.05, 887, 410, 1.23],
    ],
  ],
  [
    8.05,
    'INVESTIGATION',
    'Check the plan, the arithmetic and the dates.',
    'Local workers',
    [
      [8.05, 887, 410, 1.23],
      [8.6, 1076, 401, 1.98],
      [9.43, 1076, 461, 1.98],
      [9.93, 720, 442, 1],
    ],
  ],
  [
    9.93,
    'FINDING',
    'Two of three: Apple and Alphabet.',
    'Growth, not causation',
    [
      [9.93, 720, 442, 1],
      [10.63, 482, 364, 1.41],
      [11.1, 500, 401, 1.38],
    ],
  ],
  [
    11.1,
    'SOURCE',
    'Follow a number back to its row in the filing extract.',
    'Alphabet  /  Form 10-K',
    [
      [11.1, 500, 401, 1.38],
      [11.46, 720, 369, 1.52],
      [12.45, 720, 363, 1.6],
      [13.2, 595, 428, 1.2],
    ],
  ],
  [
    13.2,
    'DEPENDENCIES',
    'The graph shows how the growth gap was calculated.',
    'Alphabet  /  0.847 pp',
    [
      [13.2, 595, 428, 1.2],
      [13.69, 722, 441, 1],
      [14.94, 706, 440, 1.04],
    ],
  ],
  [
    15,
    'CONTRADICTION',
    'Did the team approve the release?',
    'Synthetic decision log',
    [
      [15, 735, 414, 1.48],
      [16.25, 728, 435, 1.52],
    ],
  ],
  [
    16.25,
    'CONTRADICTION',
    'Two sources disagree. The model flags both accounts.',
    'Leads, not verdicts',
    [
      [16.25, 728, 435, 1.52],
      [16.52, 712, 419, 1.72],
      [17.94, 693, 419, 1.74],
    ],
  ],
  [
    18,
    'STRESS TEST',
    'Apple’s R&D grew faster than sales in FY2026.',
    'Reported figures',
    [
      [18, 719, 434, 1],
      [19.05, 823, 420, 1.17],
      [19.86, 1070, 488, 1.91],
      [20.34, 933, 471, 1.42],
      [21.1, 776, 460, 1.09],
    ],
  ],
  [
    21.1,
    'WITHDRAWAL',
    'Withhold one 10-K. The answer becomes unknown.',
    'Simulated loss',
    [
      [21.1, 776, 460, 1.09],
      [21.44, 720, 460, 1],
      [22.52, 518, 458, 1.38],
      [23.45, 720, 460, 1],
    ],
  ],
  [
    23.45,
    'RECOVERY',
    'Restore the source. Its conclusions return.',
    'Reversible test',
    [
      [23.45, 720, 460, 1],
      [24.55, 724, 449, 1.01],
      [25.32, 720, 377, 1],
    ],
  ],
  [
    25.32,
    'TIME MACHINE',
    'What was knowable the day before the filing?',
    'Same effective date',
    [
      [25.32, 720, 377, 1],
      [26.3, 952, 486, 1.48],
      [26.85, 1080, 482, 2],
      [27.28, 1080, 492, 2],
    ],
  ],
  [
    27.28,
    'TIME MACHINE',
    'Rewind the archive. Later disclosures disappear.',
    'Historical replay',
    [
      [27.28, 1080, 492, 2],
      [27.76, 730, 452, 1.02],
      [29.12, 720, 462, 1],
      [29.95, 660, 482, 1.1],
    ],
  ],
  [
    30,
    'HANDOVER',
    'If a team leaves, which decisions lose support?',
    'Synthetic organization',
    [
      [30, 720, 418, 1],
      [30.72, 782, 449, 1.1],
      [31.33, 720, 450, 1],
      [32.31, 724, 447, 1.01],
    ],
  ],
  [
    32.31,
    'HANDOVER',
    'Restore access to the four affected records.',
    'Custody simulation',
    [
      [32.31, 724, 447, 1.01],
      [33.95, 665, 451, 1.07],
    ],
  ],
  [
    34,
    'RETRIEVAL',
    '82% recall at ten. Full hybrid search did better.',
    'SciFact  /  300 claims',
    [
      [34, 632, 461, 1.14],
      [35.02, 527, 554, 1.36],
      [35.26, 587, 523, 1.21],
      [36.15, 733, 390, 1],
    ],
  ],
  [
    36.15,
    'LOAD TEST',
    'Three interrupted jobs retried. No duplicate commits.',
    'Separate local tests',
    [
      [36.15, 733, 390, 1],
      [36.55, 722, 516, 1.18],
      [37.91, 729, 526, 1.225],
    ],
  ],
]
const cuts = [2, 6, 15, 18, 30, 34, 38]
function pose(t, path) {
  const b = path.findIndex((p) => p[0] > t)
  if (b < 1) return path[b === 0 ? 0 : path.length - 1].slice(1)
  const u = path[b - 1],
    v = path[b]
  const x = ease((t - u[0]) / (v[0] - u[0]))
  return [1, 2, 3].map((i) => mix(u[i], v[i], x))
}
function pointer(f, x, y, z) {
  if (f.x < 0) return
  g.save()
  g.translate(x + z * f.x, y + z * f.y)
  if (f.click >= 0 && f.click < 17) {
    g.beginPath()
    g.arc(0, 0, 12 + ease(f.click / 17) * 32, 0, 2 * Math.PI)
    g.strokeStyle = 'rgba(40,102,220,' + 0.86 * (1 - f.click / 17) + ')'
    g.lineWidth = 4
    g.stroke()
  }
  let a = clamp(0.82 * z, 1.28, 1.66) * (f.held ? 0.85 : 1)
  g.scale(a, a)
  g.rotate(-0.07)
  g.shadowColor = '#182a4355'
  g.shadowBlur = 5
  g.shadowOffsetY = 2
  g.beginPath()
  for (const [a, b] of [
    [0, 0],
    [1.5, 24],
    [7, 18],
    [12, 28],
    [16.5, 25.7],
    [11.4, 16],
    [20, 15],
  ])
    g.lineTo(a, b)
  g.closePath()
  g.lineJoin = 'round'
  g.strokeStyle = '#fff'
  g.lineWidth = 2.9
  g.stroke()
  g.fillStyle = ink
  g.fill()
  g.restore()
}
function lens(t, shot, src, f) {
  const [cx, cy, zoom] = pose(t, shot[4])
  const z = (zoom * W) / width
  const x = clamp(W / 2 - cx * z, W - z * width, 0),
    y = clamp(L / 2 - cy * z, L - z * height, 0)
  g.save()
  g.beginPath()
  g.rect(0, 0, W, L)
  g.clip()
  g.drawImage(src, x, y, width * z, height * z)
  pointer(f, x, y, z)
  g.restore()
}
function label(t, shot) {
  const [when, k, caption, detail] = shot
  rect(0, L, W, H - L, ink)
  const y = 1011
  text(k, 69, y + 1, 23, 'Letters', gilt, { spacing: 2.1, max: 291 })
  const a = ease((t - when) * 8.5)
  g.save()
  g.globalAlpha = a
  text(caption, 383, y + 8 + (1 - a) * 14, 48, 'Plate', paper, { spacing: -0.72, max: 1195 })
  text(detail, 1855, y, 23, 'Label', '#d0deef', { align: 'right', max: 299 })
  g.restore()
  rect(0, H - 5, (W * t) / 40, 5, gilt)
}
function logo(t, x, y, s) {
  g.save()
  g.translate(x, y)
  g.scale(s, s)
  g.rotate(0.49 + Math.sin(t * 0.9) * 0.38)
  g.strokeStyle = blue
  g.lineWidth = 1.8
  for (const r of [15, 7.5]) {
    g.beginPath()
    g.ellipse(0, 0, r, 15, 0, 0, Math.PI * 2)
    g.stroke()
  }
  g.beginPath()
  g.moveTo(-15, 0)
  g.lineTo(15, 0)
  for (const k of [-1, 1]) {
    g.moveTo(12 * k, 9 * k)
    g.quadraticCurveTo(0, 2 * k, -12 * k, 9 * k)
  }
  g.stroke()
  g.restore()
}
function bookend(t, src, closing) {
  const local = (t - (closing ? 38 : 0)) * 2.5
  rect(0, 0, W, H, paper)
  const factor = src.width / width
  const size = closing ? 1.68 + ease(local / 5) * 0.09 : 1.92 - 0.16 * ease(local / 5)
  const piece = createCanvas(Math.floor(630 * factor), Math.floor(416 * factor)),
    q = piece.getContext('2d')
  q.scale(factor, factor)
  q.drawImage(src, 80 * factor, 256 * factor, 630 * factor, 416 * factor, 0, 0, 630, 416)
  q.globalCompositeOperation = 'destination-in'
  for (const [x, y, w, h] of [
    [0, 0, 630, 0],
    [0, 0, 0, 416],
  ]) {
    const gradient = q.createLinearGradient(x, y, w, h)
    for (const [k, c] of [
      [0, '#0000'],
      [0.044, '#000'],
      [0.96, '#000'],
      [1, '#0000'],
    ])
      gradient.addColorStop(k, c)
    q.fillStyle = gradient
    q.fillRect(0, 0, 630, 416)
  }
  g.drawImage(piece, 1432 - 315 * size, 516 - 208 * size, 630 * size, 416 * size)
  logo(t, 139, 133, 2.27)
  text('ATLAS', 201, 147, 42, 'Letters', ink, { spacing: 1.8 })
  text('×', 370, 145, 36, 'Label', '#697484')
  text('ENGRAM', 422, 147, 42, 'Label', ink, { spacing: 1 })
  const lines = closing ? ['Trace a claim.', 'Try to break it.'] : ['When does a', 'finding fail?']
  for (let i = 0; i < 2; i++) {
    const z = ease((local - 0.14 * i) / 0.55)
    g.save()
    g.globalAlpha = z
    text(
      lines[i],
      93,
      474 + 157 * i + (1 - z) * 45,
      closing ? 136 : 148,
      i ? 'Emphasis' : 'Plate',
      i ? blue : ink,
      { spacing: -5.5, max: 901 },
    )
    g.restore()
  }
  const z = ease((local - 0.33) / 0.56)
  g.save()
  g.globalAlpha = z
  text(
    closing ? 'hephaistos89.github.io/atlas-engram/' : 'A local investigation engine with a memory.',
    102,
    772,
    39,
    'Label',
    ink,
    { spacing: -0.6 },
  )
  text(
    closing ? 'PUBLIC DEMO    /    NO API KEY' : 'LIVE PRODUCT CAPTURE    /    TIME COMPRESSED',
    104,
    962,
    23,
    'Letters',
    blue,
    { spacing: 2 },
  )
  g.restore()
}
let last = -1,
  src
async function draw(i) {
  const t = i / B,
    f = frames[Math.min(i, frames.length - 1)]
  if (last !== f.img) {
    src = await loadImage(dir + '/' + f.img + '.jpg')
    last = f.img
  }
  g.imageSmoothingQuality = 'high'
  if (t < 2 || t >= 38) bookend(t, src, t >= 38)
  else {
    const shot = shots.findLast((s) => s[0] <= t)
    lens(t, shot, src, f)
    label(t, shot)
  }
  for (const c of cuts) {
    const dt = i - c * B
    if (Math.abs(dt) > 12) continue
    const d = ease(Math.abs(dt) / 12) * (W + 150)
    g.save()
    g.transform(1, 0, -0.105, 1, 0, 0)
    rect(dt < 0 ? d : -d, -2, W + 150, H + 4, blue)
    rect(dt < 0 ? d - 14 : W + 150 - d, -2, 14, H + 4, gilt)
    g.restore()
  }
  if (i > bars * B - 16) rect(0, 0, W, H, 'rgba(17,30,44,' + ease((i - bars * B + 16) / 15) + ')')
}
const review = base + (draft ? '/rough-review' : '/review')
await mkdir(review, { recursive: true })
if (draft || process.env.STILLS) {
  for (let j = 0; j < 40; j++) {
    await draw(Math.round((j + 0.54) * B))
    await writeFile(review + '/' + String(j).padStart(2, '0') + '.jpg', canvas.toBuffer('image/jpeg', 96))
  }
} else {
  const path = base + '/Atlas.mp4'
  const ff = spawn(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      '1920x1080',
      '-framerate',
      '30',
      '-i',
      'pipe:0',
      '-i',
      base + '/score.wav',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '16',
      '-threads',
      '6',
      '-pix_fmt',
      'yuv420p',
      '-vf',
      'scale=out_color_matrix=bt709:out_range=tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-c:a',
      'aac',
      '-b:a',
      '224k',
      '-ar',
      '48000',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=Atlas × Engram | When does a finding fail?',
      '-metadata',
      'comment=Real application capture; time compressed. Original score. Synthetic examples marked.',
      path,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const done = once(ff, 'exit')
  for (let i = 0; i < bars * B; i++) {
    if (i % (B * 4) === 0)
      console.log('bar', i / B, 'of', bars, Math.round(process.memoryUsage().rss / 1e6) + ' MB')
    await draw(i)
    if (!ff.stdin.write(canvas.data())) await once(ff.stdin, 'drain')
  }
  ff.stdin.end()
  const [code] = await done
  assert.equal(code, 0)
  console.log(path)
}
