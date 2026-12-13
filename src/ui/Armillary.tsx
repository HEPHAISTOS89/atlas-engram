import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Rotate3d, ArrowLeft, ArrowRight } from 'lucide-react'
import { evaluate } from '../engine/evidence.ts'
import { clip, type Project } from '../engine/model.ts'
import { Stage } from '../space/Stage.tsx'
import { arrange, type Frame } from '../space/arrangement.ts'
import { landscape, project, span, depth } from '../space/relief.ts'
import { IconButton } from './common.tsx'

// A section drawing of the same surface if WebGL2 is not available.
function Section({ frame, title }: { frame: Frame; title: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = ref.current?.getContext('2d')
    if (!pen) return
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, 1440, 800)
    pen.translate(720, 400)
    const sample = landscape(frame.pins || [])
    pen.fillStyle = '#ecf3ef'
    pen.lineWidth = 1.7
    for (let j = 0; j < 96; j++) {
      const z = depth * (j / 47.5 - 1)
      pen.beginPath()
      for (let i = 0; i <= 180; i++) {
        const x = span * (i / 90 - 1)
        const q = project(x, sample(x, z), z)
        pen.lineTo(q.x * 390, -q.y * 390)
      }
      pen.strokeStyle = j % 6 === 0 ? '#15483d' : '#5c9488'
      pen.stroke()
      pen.fill()
    }
    for (const p of frame.points) {
      pen.beginPath()
      pen.arc((p.x * 390) / frame.radius, (-p.y * 390) / frame.radius, 7, 0, Math.PI * 2)
      pen.fillStyle = '#12201d'
      pen.fill()
    }
  }, [frame])
  return (
    <canvas
      ref={ref}
      width={1440}
      height={800}
      aria-label={'Source distribution for ' + title + '. Static projection.'}
    />
  )
}

export function SourceRelief({ project }: { project: Project }) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, resize] = useState({ width: 0, height: 0 })
  const [flat, fallback] = useState(false)
  const [hover, point] = useState(-1)
  const [pin, lock] = useState(-1)
  const e = useMemo(() => evaluate(project), [project])
  const frame = useMemo(
    () => arrange(e, e, project.focus, 'cover', size.width, size.height),
    [e, size, project.focus],
  )
  useLayoutEffect(() => {
    const ob = new ResizeObserver(([a]) => {
      const { width, height } = a.contentRect
      if (width && height) resize({ width, height })
    })
    ob.observe(ref.current!)
    return () => ob.disconnect()
  }, [])
  useLayoutEffect(() => {
    point(-1)
    lock(-1)
  }, [project])
  const count = frame.points.length
  const at = hover < 0 ? pin : hover
  const current = frame.points[at]
  const note =
    (count < e.available.length ? count + ' of ' : '') +
    e.available.length +
    (e.available.length === 1 ? ' source' : ' sources')
  const step = (dx: number) => lock(pin < 0 ? (dx > 0 ? 0 : count - 1) : (pin + dx + count) % count)
  return (
    <div className={'armillary' + (!flat ? ' kinetic' : '')}>
      <div className="stage-mount" ref={ref}>
        {size.width > 0 &&
          (flat ? (
            <Section frame={frame} title={project.title} />
          ) : (
            <Stage
              frame={frame}
              label={
                'Source relief for ' +
                project.title +
                '. One pin per displayed source. Height reflects the local density of entries, not market performance. Drag or use arrows to turn. Home resets.'
              }
              failed={() => fallback(true)}
              hover={at}
              point={point}
              select={(id) => {
                const i = frame.points.findIndex((p) => p.id === id)
                lock(i === pin ? -1 : i)
              }}
            />
          ))}
        {!count && <div className="no-index">No sources yet</div>}
      </div>
      {count > 0 && (
        <div className="plate-note">
          {!flat && (
            <IconButton label="Previous source preview" onClick={() => step(-1)}>
              <ArrowLeft />
            </IconButton>
          )}
          <div aria-live="polite">
            {current ? (
              <button
                className="pin-title"
                onClick={() => {
                  lock(-1)
                  point(-1)
                }}
                title={current.label + ' · ' + current.detail + ' · Clear preview'}
              >
                {clip(current.label, 66)}
                <span>{current.detail}</span>
              </button>
            ) : (
              <span title="One pin per displayed document. Height reflects the local density of entries, not financial performance.">
                {!flat && <Rotate3d />}
                {note}
                <i /> {flat ? 'Static view' : 'Drag to rotate'}
              </span>
            )}
          </div>
          {!flat && (
            <IconButton label="Next source preview" onClick={() => step(1)}>
              <ArrowRight />
            </IconButton>
          )}
        </div>
      )}
    </div>
  )
}
