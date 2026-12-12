import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { evaluate, linked } from '../engine/evidence.ts'
import type { Project } from '../engine/model.ts'
import { Rotate3d } from 'lucide-react'
import { Stage } from '../space/Stage.tsx'
import { arrange } from '../space/arrangement.ts'
import { clip } from '../engine/model.ts'

const tau = Math.PI * 2,
  cos = Math.cos,
  sin = Math.sin
type Point = { x: number; y: number; z: number }
function projectPoint(lat: number, lon: number): Point {
  const tilt = 0.4,
    roll = 0.38,
    x = cos(lat) * sin(lon),
    y = sin(lat),
    z = cos(lat) * cos(lon),
    k = y * cos(tilt) + z * sin(tilt)
  return {
    x: x * cos(roll) - k * sin(roll),
    y: x * sin(roll) + k * cos(roll),
    z: z * cos(tilt) - y * sin(tilt),
  }
}
// An orthographic, stippled plate. Every vertex is a real record or finding.
// Its position is a layout choice, not a claim of geographic coordinates.
function FlatPlate({ project }: { project: Project }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [turn, setTurn] = useState(0)
  const drag = useRef<{ x: number; t: number } | null>(null)
  const e = useMemo(() => evaluate(project), [project])
  const ids = useMemo(() => [...e.nodes.keys(), ...e.available.map((d) => d.id)].slice(0, 120), [e])
  useEffect(() => {
    const ctx = cv.current!.getContext('2d')!
    const W = 640,
      H = 540,
      r = 193
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.clearRect(0, 0, W, H)
    ctx.translate(W / 2, H / 2)
    const ink = '#123f9e',
      black = '#172b4e',
      paper = '#f7f7f1'
    function stroke(alpha: number, width: number, col = ink) {
      ctx.strokeStyle = col
      ctx.lineWidth = width
      ctx.globalAlpha = alpha
      ctx.stroke()
    }
    function line(x: number, y: number, xx: number, yy: number, alpha: number, width = 0.8, col = ink) {
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(xx, yy)
      stroke(alpha, width, col)
    }
    function ring(
      x: number,
      y: number,
      a: number,
      b: number,
      angle: number,
      alpha: number,
      width: number,
      start = 0,
      end = tau,
    ) {
      ctx.beginPath()
      ctx.ellipse(x, y, a, b, angle, start, end)
      stroke(alpha, width)
    }
    function dot(x: number, y: number, radius: number, col = ink, alpha = 1) {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, tau)
      ctx.fillStyle = col
      ctx.globalAlpha = alpha
      ctx.fill()
    }
    const tilt = -0.36
    const band = (front: boolean) => {
      const a = front ? 0 : Math.PI,
        b = a + Math.PI
      for (const [rx, ry, width] of [
        [304, 94, 1.4],
        [300, 92, 0.8],
        [297, 90, 0.5],
      ]) {
        ring(0, 0, rx, ry, tilt, 0.86, width, a, b)
      }
      ctx.save()
      ctx.rotate(tilt)
      for (let i = 0; i < 180; i++) {
        const t = a + (i * Math.PI) / 180
        const l = i % 10 === 0 ? 10 : i % 5 === 0 ? 6 : 3
        line(304 * cos(t), 94 * sin(t), (304 + l) * cos(t), (94 + l * 0.53) * sin(t), 0.74, 0.65)
      }
      ctx.restore()
    }
    line(-305, 0, 305, 0, 0.22, 0.7)
    line(0, -256, 0, 256, 0.22, 0.7)
    line(-112, 260, 112, -260, 0.58, 1.3)
    for (const s of [-1, 1]) {
      dot(104 * s, -242 * s, 4)
      dot(104 * s, -242 * s, 2, paper)
    }
    ctx.setLineDash([2, 4])
    ring(0, 0, 235, 235, 0, 0.48, 0.95)
    ctx.setLineDash([])
    for (let i = 0; i < 360; i++) {
      const t = (i * tau) / 360,
        l = i % 10 === 0 ? 12 : i % 5 === 0 ? 6 : 2
      line(
        222 * cos(t),
        222 * sin(t),
        (222 + l) * cos(t),
        (222 + l) * sin(t),
        0.64,
        i % 10 === 0 ? 0.95 : 0.65,
      )
    }
    ring(0, 0, 222, 222, 0, 0.7, 0.75)
    ring(0, 0, 218, 218, 0, 0.77, 0.65)
    ring(0, 0, 204, 204, 0, 0.88, 1.4)
    ring(0, 0, 208, 208, 0, 0.48, 0.65)
    band(false)
    dot(0, 0, r, paper)
    // Reproducible pointillist engraving instead of a bitmap or a gradient.
    let seed = 981
    const rnd = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    for (let row = -91; row < 92; row++) {
      for (let col = -91; col < 92; col++) {
        const x = (col + 0.22 * rnd()) / 92,
          y = (row + 0.19 * rnd()) / 92,
          z = Math.sqrt(1 - x * x - y * y)
        if (!Number.isFinite(z)) continue
        const shade = Math.max(0.025, 0.52 + 0.19 * x + 0.38 * y - 0.53 * z)
        if (rnd() < 0.32 + shade * 1.4) dot(x * r, y * r, 0.24 + 0.83 * shade, ink, 0.3 + 0.48 * shade)
      }
    }
    function mesh(a: number, meridian: boolean, strong: boolean) {
      ctx.beginPath()
      let drawing = false
      for (let k = -100; k <= 100; k++) {
        const t = (k * Math.PI) / 100,
          p = meridian ? projectPoint(t / 2, a + turn) : projectPoint(a, t)
        if (p.z <= 0) {
          drawing = false
          continue
        }
        if (!drawing) ctx.moveTo(r * p.x, r * p.y)
        else ctx.lineTo(r * p.x, r * p.y)
        drawing = true
      }
      stroke(strong ? 0.72 : 0.39, strong ? 1.05 : 0.7)
    }
    for (let a = -11; a <= 11; a++) mesh((a * Math.PI) / 24, false, a === 0)
    for (let n = 0; n < 36; n++) mesh((n * tau) / 36, true, n % 6 === 0)
    ring(0, 0, r, r, 0, 0.95, 1.3)
    const pts = new Map(
      ids.map((id, i) => {
        const y = 1 - (2 * (i + 0.5)) / ids.length
        const p = projectPoint(Math.asin(y), 2.4 * i + turn + 0.3)
        return [id, p]
      }),
    )
    for (const [id, a] of pts) {
      for (const neighbor of linked(e, id)) {
        const b = pts.get(neighbor)
        if (!b || id >= neighbor) continue
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        ctx.beginPath()
        ctx.moveTo(r * a.x, r * a.y)
        ctx.quadraticCurveTo(
          r * ((a.x + b.x) * 0.55 + (b.y - a.y) * 0.17),
          r * ((a.y + b.y) * 0.55 + (a.x - b.x) * 0.17),
          r * b.x,
          r * b.y,
        )
        stroke(a.z + b.z > 0 ? 0.72 : 0.34, Math.max(0.75, 1.5 - dist * 0.29))
      }
    }
    for (const [id, p] of [...pts].sort((a, b) => a[1].z - b[1].z)) {
      const source = e.byId.has(id)
      const size = (source ? 5 : e.nodes.get(id)?.rule ? 3.6 : 2.9) * (1 + p.z * 0.24)
      const x = p.x * r,
        y = p.y * r
      if (source) ring(x, y, size + 4, size + 4, 0, 0.7, 1)
      dot(x, y, size + 1.25, paper)
      dot(x, y, size, source ? black : ink, 0.85 + p.z * 0.15)
    }
    band(true)
    ctx.globalAlpha = 1
  }, [ids, e, turn])
  return (
    <div className="armillary">
      <canvas
        ref={cv}
        width={1280}
        height={1080}
        aria-label={'Evidence globe for ' + project.title + '. Drag or use arrow keys to rotate.'}
        tabIndex={0}
        onKeyDown={(ev) => {
          if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
            ev.preventDefault()
            setTurn((t) => t + (ev.key === 'ArrowRight' ? 0.22 : -0.22))
          }
        }}
        onPointerDown={(ev) => {
          drag.current = { x: ev.clientX, t: turn }
          ev.currentTarget.setPointerCapture(ev.pointerId)
        }}
        onPointerMove={(ev) => {
          if (drag.current) setTurn(drag.current.t + (ev.clientX - drag.current.x) / 95)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      />
      <div className="plate-meta">
        <span>
          <Rotate3d />
          Drag to rotate
        </span>
        <span>Flat projection</span>
      </div>
    </div>
  )
}

export function Armillary({ project }: { project: Project }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ width: 0, height: 0 })
  const [flat, fallback] = useState(false)
  const [hover, point] = useState(-1)
  const e = useMemo(() => evaluate(project), [project])
  const frame = useMemo(
    () => arrange(e, e, project.focus, 'plate', size.width, size.height),
    [e, size, project.focus],
  )
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const ob = new ResizeObserver(([a]) => {
      const { width, height } = a.contentRect
      if (width && height) resize({ width, height })
    })
    ob.observe(node)
    return () => ob.disconnect()
  }, [flat])
  useEffect(() => point(-1), [project])
  if (flat) return <FlatPlate project={project} />
  const current = frame.points[hover]
  return (
    <div className="armillary kinetic">
      <div className="stage-mount" ref={ref}>
        {size.width > 0 && (
          <Stage
            frame={frame}
            label={
              '3D evidence globe for ' + project.title + '. Use arrow keys or drag to turn it. Home resets.'
            }
            failed={() => fallback(true)}
            hover={hover}
            point={point}
          />
        )}
      </div>
      <div className="plate-note" aria-hidden="true">
        {current ? (
          <span>
            {clip(current.label, 32)} · {clip(current.detail, 36)}
          </span>
        ) : (
          <span>
            <Rotate3d /> Drag to rotate
          </span>
        )}
      </div>
    </div>
  )
}
