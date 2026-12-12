import { useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { annotate, measure } from './captions.ts'
import type { Frame } from './arrangement.ts'
import type { atelier, Coordinates, Pose } from './atelier.ts'

export const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

type Props = {
  frame: Frame
  label: string
  failed: () => void
  hover: number
  point: (index: number) => void
  select?: (id: string) => void
  zoom?: number
  rescale?: (scale: number) => void
  reset?: number
  children?: ReactNode
}

const neutral = (): Pose => ({ yaw: 0, pitch: 0, scale: 1, x: 0, y: 0 })
const keys = ['yaw', 'pitch', 'scale', 'x', 'y'] as const

// Keep a single WebGL canvas around as the selected case / input data change.
// Animate between poses only, never burn frames in an unattended tab.
function connect(root: HTMLDivElement, canvas: HTMLCanvasElement, make: typeof atelier, initial: Props) {
  const scene = make(canvas)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let data = initial,
    index = -1,
    raf = 0,
    start = -Infinity
  const pose = neutral(),
    target = neutral()
  const touches = new Map<number, [number, number]>()
  let tapped: string | undefined
  let drag: { x: number; y: number; origin: Pose; moved: boolean; pan: boolean } | undefined
  let markers: ReturnType<typeof measure> = []
  let focus: SVGGElement | null = null
  let positions: Coordinates[] = []
  let pinch: { distance: number; scale: number } | undefined
  const listeners = new AbortController()
  const { signal } = listeners

  function show(index2: number) {
    if (index2 === index) return
    index = index2
    data.point(index)
  }

  function draw() {
    scene.highlight(index)
    const { projected, adjacent } = scene.paint(pose, (performance.now() - start) / 700)
    positions = projected
    annotate(markers, data.frame, positions, pose.scale, index, adjacent)
    if (focus) {
      const p = positions[Number(focus.dataset.index)]
      if (p) focus.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ')')
    }
  }

  function paint(now = false) {
    cancelAnimationFrame(raf)
    if (now || motion.matches) {
      Object.assign(pose, target)
      draw()
      return
    }
    let last = performance.now()
    function move(time: number) {
      const k = 1 - Math.exp(-clamp(time - last, 5, 50) / 62)
      last = time
      let again = false
      for (const key of keys) {
        const delta = target[key] - pose[key]
        const epsilon = key === 'x' || key === 'y' ? 0.1 : 0.00045
        if (Math.abs(delta) < epsilon) pose[key] = target[key]
        else {
          pose[key] += delta * k
          again = true
        }
      }
      draw()
      if (again || time - start < 700) raf = requestAnimationFrame(move)
    }
    raf = requestAnimationFrame(move)
  }

  // The focused projection keeps both principal inputs in view. The universe
  // and cover have no such constraint and can turn entirely around.
  function turn(yaw: number, pitch: number) {
    const limit = data.frame.view === 'trace'
    target.yaw = limit ? clamp(yaw, -0.77, 0.77) : yaw
    target.pitch = limit ? clamp(pitch, -0.48, 0.48) : clamp(pitch, -Math.PI / 2, Math.PI / 2)
  }
  function pan(x: number, y: number) {
    const f = data.frame
    const lim = target.scale * 0.55
    target.x = clamp(x, -f.width * lim, f.width * lim)
    target.y = clamp(y, -f.height * lim, f.height * lim)
  }
  function pick(ev: PointerEvent) {
    const b = canvas.getBoundingClientRect()
    const x = ev.clientX - b.left,
      y = ev.clientY - b.top
    let best = -1,
      d = Infinity
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i]
      const dx = p.x - x,
        dy = p.y - y,
        dist = dx * dx + dy * dy
      const r = Math.max(ev.pointerType === 'touch' ? 18 : 8, data.frame.points[i].size * pose.scale + 3)
      if (dist <= r * r && (dist < d - 0.1 || (Math.abs(dist - d) <= 0.1 && p.z > positions[best].z))) {
        d = dist
        best = i
      }
    }
    return best
  }
  function separation() {
    const [a, b] = Array.from(touches.values())
    return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))
  }
  canvas.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.button !== 0) return
      tapped = undefined
      canvas.setPointerCapture(ev.pointerId)
      touches.set(ev.pointerId, [ev.clientX, ev.clientY])
      if (touches.size === 2 && data.rescale) {
        pinch = { distance: separation(), scale: pose.scale }
        drag = undefined
      } else {
        drag = {
          x: ev.clientX,
          y: ev.clientY,
          origin: { ...pose },
          moved: false,
          pan: !!data.rescale && (ev.shiftKey || (ev.pointerType === 'touch' && pose.scale > 1)),
        }
      }
      canvas.classList.add('moving')
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (ev) => {
      if (!touches.has(ev.pointerId)) {
        if (ev.pointerType === 'mouse' && data.frame.view !== 'trace') {
          const hot = pick(ev)
          show(hot)
          canvas.classList.toggle('targeted', !!data.select && hot !== -1)
        }
        return
      }
      touches.set(ev.pointerId, [ev.clientX, ev.clientY])
      if (pinch && touches.size === 2) {
        data.rescale?.((pinch.scale * separation()) / pinch.distance)
        return
      }
      if (!drag) return
      const dx = ev.clientX - drag.x,
        dy = ev.clientY - drag.y
      if (!drag.moved && dx * dx + dy * dy < 12) return
      drag.moved = true
      show(-1)
      if (drag.pan) pan(drag.origin.x + dx, drag.origin.y + dy)
      else {
        const speed = (data.frame.view === 'trace' ? 0.85 : 1.9) / Math.max(data.frame.radius, 64)
        turn(drag.origin.yaw + dx * speed, drag.origin.pitch - dy * speed)
      }
      paint(true)
    },
    { signal },
  )
  function release(ev: PointerEvent) {
    if (!touches.delete(ev.pointerId)) return
    if (drag && !drag.moved && ev.type === 'pointerup' && data.frame.view !== 'trace') {
      const active = pick(ev)
      if (active >= 0) {
        if (data.select) tapped = data.frame.points[active].id
        else show(active)
      }
    }
    pinch = undefined
    drag = undefined
    canvas.classList.remove('moving')
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, release, { signal })
  // A tap also generates a click. Replacing the canvas on pointerup can
  // deliver that click to a newly rendered label at the same pixel.
  canvas.addEventListener(
    'click',
    () => {
      const id = tapped
      tapped = undefined
      if (id) data.select?.(id)
    },
    { signal },
  )
  canvas.addEventListener(
    'pointerleave',
    () => {
      if (data.frame.view !== 'trace' && !drag) show(-1)
    },
    { signal },
  )
  canvas.addEventListener(
    'keydown',
    (ev) => {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return
      const x = Number(ev.key === 'ArrowRight') - Number(ev.key === 'ArrowLeft')
      const y = Number(ev.key === 'ArrowDown') - Number(ev.key === 'ArrowUp')
      if (ev.key === 'Home' || ev.key === '0') {
        Object.assign(target, neutral())
        data.rescale?.(1)
      } else if (data.rescale && (ev.key === '+' || ev.key === '=' || ev.key === '-')) {
        data.rescale(target.scale * (ev.key === '-' ? 0.8 : 1.25))
      } else if (x || y) {
        if (ev.shiftKey && data.rescale) pan(target.x + x * 38, target.y + y * 38)
        else turn(target.yaw + x * 0.24, target.pitch - y * 0.22)
      } else return
      ev.preventDefault()
      paint(true)
    },
    { signal },
  )
  canvas.addEventListener(
    'wheel',
    (ev) => {
      if (!data.rescale || !ev.altKey || ev.metaKey || ev.ctrlKey) return
      ev.preventDefault()
      data.rescale(target.scale * (ev.deltaY < 0 ? 1.12 : 1 / 1.12))
    },
    { signal, passive: false },
  )

  document.fonts.addEventListener(
    'loadingdone',
    () => {
      if (!markers.length) return
      markers = measure(root)
      draw()
    },
    { signal },
  )

  function apply(next: Props, first = false) {
    const previous = data
    data = next
    const changed = first || previous.frame !== data.frame
    const reset = data.reset !== previous.reset
    if (changed) {
      const transition = scene.replace(data.frame, !motion.matches)
      if (transition !== 'continue') start = transition === 'start' ? performance.now() : -Infinity
      markers = measure(root)
      focus = root.querySelector<SVGGElement>('.space-picker')
    }
    index = data.hover < data.frame.points.length ? data.hover : -1
    if (reset || previous.frame.view !== data.frame.view) {
      Object.assign(target, neutral())
      if (changed) Object.assign(pose, target)
    }
    target.scale = data.zoom ?? 1
    pan(target.x, target.y)
    const selected = positions[index]
    if (
      !changed &&
      previous.hover !== data.hover &&
      selected &&
      (focus || markers[index]?.button)?.matches(':focus-visible')
    ) {
      const { width, height } = data.frame
      const { x, y } = selected
      if (x < 32 || x > width - 32 || y < 32 || y > height - 32) {
        pan(pose.x + width / 2 - x, pose.y + height / 2 - y)
        Object.assign(pose, target)
      }
    }
    if (first && !motion.matches && data.frame.view === 'plate') {
      pose.yaw = -0.49
      pose.pitch = 0.15
      pose.scale = 0.947
    }
    if (changed || previous.hover !== data.hover) draw()
    if (keys.some((key) => pose[key] !== target[key]) || start + 700 > performance.now()) paint(false)
    root.dataset.ready = 'true'
  }
  apply(initial, true)
  return {
    apply,
    close() {
      listeners.abort()
      cancelAnimationFrame(raf)
      scene.close()
    },
  }
}

export function Stage(props: Props) {
  const node = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<ReturnType<typeof connect> | null>(null)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
    stage.current?.apply(props)
  }, [props])
  useEffect(() => {
    let live = true
    const c = canvas.current!
    const failed = () => {
      if (live) latest.current.failed()
    }
    c.addEventListener('webglcontextlost', failed)
    import('./atelier.ts')
      .then(({ atelier }) => {
        if (!live) return
        stage.current = connect(node.current!, c, atelier, latest.current)
      })
      .catch(failed)
    return () => {
      live = false
      c.removeEventListener('webglcontextlost', failed)
      stage.current?.close()
      stage.current = null
    }
  }, [])
  return (
    <div ref={node} className={'space-stage ' + props.frame.view}>
      <canvas
        tabIndex={0}
        aria-label={props.label}
        ref={canvas}
        style={{ touchAction: (props.zoom || 1) > 1 ? 'none' : 'pan-y' }}
      />
      {props.children}
    </div>
  )
}
