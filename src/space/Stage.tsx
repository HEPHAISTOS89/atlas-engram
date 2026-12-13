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

const travelTime = 270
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
  let legends: HTMLElement[] = []
  let markers: ReturnType<typeof measure> = []
  let caption: HTMLElement | null = null
  let tagWidth = 0
  let focus: SVGGElement | null = null
  let positions: Coordinates[] = []
  let pinch: { distance: number; scale: number } | undefined
  const listeners = new AbortController()
  const { signal } = listeners
  let instant = false
  document.addEventListener(
    'keydown',
    () => {
      instant = true
    },
    { signal, capture: true },
  )
  document.addEventListener(
    'pointerdown',
    () => {
      instant = false
    },
    { signal, capture: true },
  )
  canvas.addEventListener(
    'wheel',
    () => {
      instant = false
    },
    { signal, passive: true },
  )
  motion.addEventListener(
    'change',
    () => {
      if (motion.matches) {
        start = -Infinity
        paint(true)
      }
    },
    { signal },
  )
  window.addEventListener(
    'blur',
    () => {
      touches.clear()
      drag = undefined
      pinch = undefined
      tapped = undefined
      canvas.classList.remove('moving')
    },
    { signal },
  )

  function show(index2: number) {
    if (index2 === index) return
    index = index2
    data.point(index)
  }

  // One label, attached to the same projection used by picking. Never
  // cover another point; the inspector remains available if no slot fits.
  function placeCaption(el: HTMLElement) {
    const i = Number(el.dataset.index)
    const p = positions[i]
    const { width, height, points } = data.frame
    if (!p || !tagWidth || p.x < 0 || p.x > width || p.y < 0 || p.y > height) return false
    const d = Math.max(16, points[i].size * pose.scale * 1.65) + 8
    const x = p.x - tagWidth / 2
    if (x < (width >= 851 ? 104 : 5) || x + tagWidth > width - 5) return false
    for (const above of [false, true]) {
      const y = above ? p.y - d - 28 : p.y + d
      if (y < 6 || y + 28 > height - 38) continue
      if (
        positions.some((q, j) => {
          const r = points[j].size * pose.scale + 4
          return q.x > x - r && q.x < x + tagWidth + r && q.y > y - r && q.y < y + 28 + r
        })
      )
        continue
      const side = above ? 'above' : 'below'
      if (el.dataset.side !== side) el.dataset.side = side
      el.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)'
      return true
    }
    return false
  }
  function draw() {
    scene.highlight(index)
    const { projected, adjacent, legend } = scene.paint(pose, (performance.now() - start) / travelTime)
    positions = projected
    if (caption) {
      const shown = placeCaption(caption)
      if (caption.hidden === shown) caption.hidden = !shown
    }
    legends.forEach((el, i) => {
      const p = legend[i]
      if (!p) return
      el.style.transform =
        'translate3d(' +
        Math.max(94, p.x - data.frame.width * 0.142).toFixed(1) +
        'px,' +
        Math.max(22, p.y).toFixed(1) +
        'px,0) translate(-100%, -50%)'
      el.hidden =
        p.x < 85 ||
        p.y < -1 ||
        p.y > data.frame.height - 16 ||
        pose.scale > 1.1 ||
        Math.abs(pose.yaw) > 0.24 ||
        Math.abs(pose.pitch) > 0.14
    })
    annotate(markers, data.frame, positions, pose.scale, index, adjacent)
    if (focus) {
      const p = positions[Number(focus.dataset.index)]
      if (p) focus.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ')')
    }
  }

  function paint(now = false) {
    cancelAnimationFrame(raf)
    if (now || instant || motion.matches) {
      Object.assign(pose, target)
      draw()
      return
    }
    let last = performance.now()
    function move(time: number) {
      const k = 1 - Math.exp(-clamp(time - last, 5, 50) / 34)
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
      if (again || time - start < travelTime) raf = requestAnimationFrame(move)
    }
    raf = requestAnimationFrame(move)
  }

  // The focused projection keeps both principal inputs in view. The universe
  // and cover have no such constraint and can turn entirely around.
  function turn(yaw: number, pitch: number) {
    if (data.frame.view === 'cover') {
      target.pitch = clamp(pitch, -0.32, 0.32)
      target.yaw = clamp(yaw, -1.18, 1.18)
      return
    }
    if (data.frame.view === 'plate') {
      target.yaw = clamp(yaw, -1.1, 1.1)
      // The plates already slope in world space. Near -0.24 radians a
      // whole sheet projects onto a line and distinct hit targets coincide.
      target.pitch = clamp(pitch, -0.105, 0.235)
      return
    }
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
      if (ev.button !== 0 || touches.size >= (data.rescale ? 2 : 1)) return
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
        const tilt = data.frame.view === 'plate' ? 0.32 : 1
        turn(drag.origin.yaw + dx * speed, drag.origin.pitch - dy * speed * tilt)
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
        else turn(target.yaw + x * 0.24, target.pitch - y * (data.frame.view === 'plate' ? 0.055 : 0.22))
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
      const transition = scene.replace(data.frame, !motion.matches && !instant)
      if (transition !== 'continue') start = transition === 'start' ? performance.now() : -Infinity
      markers = measure(root)
      legends = Array.from(root.querySelectorAll<HTMLElement>('.shelf-label'))
      focus = root.querySelector<SVGGElement>('.space-picker')
      caption = root.querySelector<HTMLElement>('.layer-caption')
    }
    if (caption && (changed || previous.hover !== data.hover)) {
      caption.hidden = false
      tagWidth = caption.offsetWidth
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
    if (
      (first || previous.frame.view !== data.frame.view) &&
      !instant &&
      !motion.matches &&
      data.frame.view === 'plate' &&
      document.documentElement.dataset.input !== 'keys'
    ) {
      pose.yaw = -0.13
      pose.pitch = 0.046
      pose.scale = 0.96
    }
    if (first && !motion.matches && data.frame.view === 'cover') {
      pose.yaw = -0.12
      pose.pitch = -0.045
      pose.scale = 0.98
    }
    if (changed || previous.hover !== data.hover) draw()
    if (keys.some((key) => pose[key] !== target[key]) || start + travelTime > performance.now())
      paint(false)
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
    <div
      ref={node}
      className={
        'space-stage ' +
        (props.frame.view === 'cover'
          ? 'plate cover'
          : props.frame.view === 'plate'
            ? 'layers'
            : props.frame.view)
      }
    >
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
