// Production frames, one original local score and a restrained type strip.
// No UI elements are re-drawn. A cursor, lens moves and lower thirds belong
// to the edit. The app itself captures both proof and withdrawal.
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = 'work/screen/atlas'
const dir = base + '/reading-take'
const sheet = JSON.parse(await readFile(dir + '/frames.json', 'utf8'))
const { bar: B, length: N, frames, errors, width, height } = sheet
assert.deepEqual([B, N, width, height, frames.length, errors.length], [75, 24, 1440, 810, 1725, 0])
const W = 1920,
  H = 1080,
  H1 = 956
const board = createCanvas(W, H),
  g = board.getContext('2d')
for (const face of ['Plate', 'Emphasis', 'Letters', 'Label'])
  assert.ok(GlobalFonts.registerFromPath(base + '/' + face + '.ttf', face))
const ink = '#12201d',
  paper = '#f7f9f8',
  pine = '#006754',
  muted = '#49615a'
const clamp = (x) => Math.max(0, Math.min(1, x)),
  ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
function label(value, x, y, face, size, color, align = 'left') {
  g.font = size + 'px "' + face + '"'
  g.textAlign = align
  g.fillStyle = color
  g.fillText(value, x, y)
}
const chapters = [
  [0, 'Research library', 'Each pin is a document.'],
  [2.07, 'Question', 'Which companies grew R&D faster than revenue?'],
  [3.4, 'Investigation', 'Two of three. What could change the answer?'],
  [5.4, 'Countercheck', 'Withhold one source. One comparison loses support.'],
  [6.67, 'Countercheck', 'Restore it. Alphabet returns.'],
  [7.47, 'Source check', 'Open the exact row behind a number.'],
  [9.04, 'Evidence map', 'Follow the calculation back to its sources.'],
  [10.26, 'Evidence map', 'Reports, figures and calculations share one graph.'],
  [12.46, 'Apple  ·  FY2026', 'Now remove one filing.'],
  [14.69, 'Withdrawal', 'Two growth rates lose support. The answer is unknown.'],
  [16.39, 'Restoration', 'Restore the source. Check the result again.'],
  [17.5, 'Three Canadian filings', 'A new question on three imported public reports.'],
  [19.96, 'Growth gap', 'Only TD clears the 100 percentage point threshold.'],
]
function cursor(f) {
  if (f.x < 0) return
  g.save()
  g.translate(f.x, f.y)
  const size = 1.16 * (f.held ? 0.9 : 1)
  g.scale(size, size)
  g.shadowColor = 'rgba(0,0,0,.18)'
  g.shadowBlur = 4
  g.shadowOffsetY = 1
  if (f.click >= 0 && f.click < 11) {
    g.beginPath()
    g.arc(0, 0, 5 + 13 * ease(f.click / 11), 0, Math.PI * 2)
    g.strokeStyle = 'rgba(0,95,76,' + (1 - f.click / 11) * 0.5 + ')'
    g.lineWidth = 1.6
    g.stroke()
  }
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(1, 18)
  g.lineTo(5.6, 13.8)
  g.lineTo(9.5, 21.6)
  g.lineTo(13.2, 19.9)
  g.lineTo(9, 12)
  g.lineTo(15.8, 12)
  g.closePath()
  g.strokeStyle = '#fff'
  g.lineWidth = 2
  g.lineJoin = 'round'
  g.stroke()
  g.fillStyle = ink
  g.fill()
  g.restore()
}
// [bar, magnification, camera target in CSS pixels]. Studio controls are
// intentionally different from application time or measured inference time.
const key = [
  [0, 2.03, 420, 552],
  [1.6, 1, 720, 405],
  [2.35, 1, 720, 405],
  [2.88, 1.17, 650, 344],
  [3.63, 1, 720, 405],
  [4.44, 1.14, 720, 405],
  [5.34, 1.14, 720, 405],
  [5.87, 1.58, 486, 552],
  [6.8, 1.58, 486, 552],
  [7.3, 1.38, 560, 447],
  [7.9, 1.04, 720, 405],
  [8.72, 1.04, 720, 405],
  [9.15, 1, 720, 405],
  [10.32, 1, 720, 405],
  [11.3, 1.67, 494, 421],
  [12.45, 1.67, 495, 424],
  [12.46, 1, 720, 405],
  [13.9, 1, 720, 405],
  [14.78, 1, 720, 405],
  [15.35, 1.07, 659, 452],
  [15.94, 1.07, 659, 452],
  [16.27, 1, 720, 405],
  [17.49, 1, 720, 405],
  [17.5, 1, 720, 405],
  [18.45, 1, 720, 405],
  [19, 1, 720, 405],
  [20.1, 1.15, 620, 490],
  [20.73, 1.59, 505, 387],
  [21.83, 1.59, 505, 387],
  [22.96, 1.66, 515, 452],
]
function lens(t) {
  let k = key.findLastIndex(([cue]) => cue <= t)
  const a = key[k],
    b = key[k + 1] || a
  const f = a === b ? 0 : ease((t - a[0]) / (b[0] - a[0]))
  return a.slice(1).map((x, j) => x + (b[j + 1] - x) * f)
}
async function draw(i) {
  g.fillStyle = paper
  g.fillRect(0, 0, W, H)
  const t = i / B
  if (t < 23) {
    const frame = frames[i]
    const img = await loadImage(dir + '/' + frame.img + '.jpg')
    const [z, x, y] = lens(t),
      scale = ((H1 - 8) / height) * z
    const dx = Math.max(W - width * scale - 99, Math.min(99, W / 2 - x * scale))
    const dy = Math.min(0, Math.max(H1 - height * scale, H1 / 2 - y * scale))
    g.save()
    g.beginPath()
    g.rect(0, 0, W, H1)
    g.clip()
    g.fillStyle = '#fff'
    g.fillRect(0, 0, W, H1)
    g.translate(dx, dy)
    g.scale(scale, scale)
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, 0, 0, width, height)
    cursor(frame)
    g.restore()
    g.fillStyle = '#d5e0db'
    g.fillRect(0, H1, W, 2)
    const [start, k, title] = chapters.findLast(([u]) => u <= t)
    const v = ease(((t - start) * B) / 7)
    g.save()
    g.globalAlpha = v
    label(title, 116, 1034 + 6 * (1 - v), 'Plate', 44, ink)
    label(k, 1804, 1027, 'Label', 25, pine, 'right')
    g.restore()
  } else {
    const a = ease(((t - 23) * B) / 8)
    g.save()
    g.globalAlpha = a
    label('ATLAS   ×   ENGRAM', W / 2, 430, 'Letters', 29, pine, 'center')
    label('Can the answer survive a missing source?', W / 2, 568 + 8 * (1 - a), 'Plate', 81, ink, 'center')
    label(
      'Local analysis   /   Public filings   /   Wait times condensed',
      W / 2,
      665,
      'Label',
      25,
      muted,
      'center',
    )
    g.restore()
  }
}
if (process.env.STILLS) {
  await mkdir(base + '/edition-review', { recursive: true })
  for (const [j, t] of [
    0.24, 1.6, 3.5, 4.98, 6.44, 7.46, 8.1, 10.75, 11.75, 13.08, 15.37, 16.99, 17.86, 19.58, 21, 22.72,
    23.59,
  ].entries()) {
    await draw(Math.floor(t * B))
    await writeFile(base + '/edition-review/' + j + '.jpg', board.toBuffer('image/jpeg', 94))
  }
} else {
  const args = [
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
    '-t',
    '60',
    '-filter:a',
    'afade=t=out:st=57.2:d=2.8',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'fast',
    '-threads',
    '5',
    '-crf',
    '15',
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
    'title=ATLAS × ENGRAM | The missing source',
    '-metadata',
    'comment=Real app, local analysis. Public records. Edited camera and condensed waits. Original score.',
    base + '/Edition.mp4',
  ]
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] })
  const done = once(ff, 'exit')
  for (let i = 0; i < N * B; i++) {
    if (i % 300 === 0) console.log(i)
    await draw(i)
    if (!ff.stdin.write(board.data())) await once(ff.stdin, 'drain')
  }
  ff.stdin.end()
  assert.equal((await done)[0], 0)
}
