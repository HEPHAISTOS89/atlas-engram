import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  OrthographicCamera,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { connected, tau } from './arrangement.ts'
import type { Frame, Member } from './arrangement.ts'

const ochre = '#986124',
  blue = '#124ac0',
  ink = '#152d60',
  gold = '#d5a65d',
  red = '#d13b18',
  ivory = '#fff9e5'
const xAxis = new Vector3(1, 0, 0),
  yAxis = new Vector3(0, 1, 0),
  zAxis = new Vector3(0, 0, 1)
const turn = (axis: Vector3, a: number) => new Quaternion().setFromAxisAngle(axis, a)
const layers = 10000
const horizon = new Quaternion().setFromEuler(new Euler(1.19, -0.08, 0.34, 'ZXY'))
const normal = zAxis.clone().applyQuaternion(horizon)

// An analytical studio reflection. Broad overhead light, narrow key and
// opposing rim give the turned parts a readable silhouette at phone sizes.
// No HDR bundle, textures, postprocessing or time-varying shader noise.
const vertexShader = `
varying vec3 vN;
varying vec3 vCol;
void main() {
  mat3 T = mat3(instanceMatrix);
  vec3 n = normal / vec3(dot(T[0],T[0]),dot(T[1],T[1]),dot(T[2],T[2]));
  vN = normalMatrix * T * n;
  vCol = instanceColor;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0);
}`
const fragmentShader = `
varying vec3 vN;
varying vec3 vCol;
void main() {
  vec3 n = normalize(vN);
  vec3 r = reflect(vec3(0.,0.,-1.), n);
  float edge = pow(1. - max(0.,n.z), 3.);
  float day = max(0.,dot(n,normalize(vec3(-.5,.69,.67))));
  float warm = step(vCol.b,vCol.r);
  vec3 satin = vCol * (.23 + .59 * max(0., n.y) + .49*day + .24 * max(0.,n.x));
  vec3 strip = normalize(vec3(-.6,.6,.47));
  float spec = pow(max(0.,dot(strip,r)),18.);
  float light = smoothstep(.15,.2,r.y+.15*r.x) * (1.-smoothstep(.3,.75,r.y+.15*r.x));
  float top = smoothstep(.62,.67,r.y) * (1.-smoothstep(.9,.95,r.y));
  float rim = smoothstep(.76,.81,abs(r.x))*(1.-smoothstep(.88,.92,abs(r.x)));
  vec3 reflected = (vec3(.84,.89,1.) * (.14*light + .13*rim + .24*top)
    + vec3(1.)*(.68*spec + .22 * edge)) * mix(vec3(.89,.94,1.),vec3(1.,.95,.78),warm);
  vec3 col = satin + reflected*mix(.5,1.,warm) + (.24*day*day+edge*.41)*vCol;
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`

type Shape = 'point' | 'gem' | 'orb' | 'ball' | 'ring' | 'thread' | 'drum' | 'block'
type Dimensions = [number, number, number]
const model = {
  point: () => new CylinderGeometry(0, 1, 1, 12),
  gem: () => new OctahedronGeometry(1),
  orb: () => new SphereGeometry(1, 30, 20),
  ball: () => new SphereGeometry(1, 10, 7),
  ring: () => new TorusGeometry(1, 0.018, 8, 96),
  thread: () => new TorusGeometry(1, 0.0064, 6, 128),
  drum: () => new CylinderGeometry(1, 1, 1, 96).rotateX(Math.PI / 2),
  block: () => new BoxGeometry(1, 1, 1),
}
const V = (p: Member) => new Vector3(p.x, p.y, p.z)
const zero = new Vector3()
function palette(p: Member) {
  return p.lost || p.state === 'Conflict'
    ? red
    : p.state === 'Unknown'
      ? '#99a4a9'
      : p.assumed
        ? ochre
        : p.kind === 'source'
          ? ink
          : p.kind === 'calculation'
            ? '#0d388f'
            : blue
}

// Instance engravings, ticks and jewellery by shape, not per node or per edge.
function cast(parent: Group) {
  const parts = new Map<Shape, { matrices: Matrix4[]; colors: Color[] }>()
  function part(
    shape: Shape,
    tint: string,
    position: Vector3,
    size: Dimensions | number,
    q = new Quaternion(),
  ) {
    const row = parts.get(shape) || { matrices: [], colors: [] }
    const d = typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size)
    row.matrices.push(new Matrix4().compose(position, q, d))
    row.colors.push(new Color(tint))
    parts.set(shape, row)
  }
  function finish() {
    const material = new ShaderMaterial({ vertexShader, fragmentShader })
    for (const [shape, p] of parts) {
      const batch = new InstancedMesh(model[shape](), material, p.colors.length)
      p.colors.forEach((c, i) => {
        batch.setMatrixAt(i, p.matrices[i])
        batch.setColorAt(i, c)
      })
      batch.frustumCulled = false
      parent.add(batch)
    }
  }
  return { part, finish }
}

function armature(radius: number) {
  const root = new Group()
  const { part, finish } = cast(root)
  const bearing = new Quaternion().setFromEuler(new Euler(0.19, 0.14, -0.39, 'ZXY'))
  const at = (x = 0, y = 0, z = 0, q = bearing) => new Vector3(x, y, z).applyQuaternion(q)
  const band = (r: number, q: Quaternion, count: number) => {
    const w = 0.069
    const ring = (offset: number) => at(0, 0, offset, q)
    const accent = '#1649a6'
    for (const sign of [-1, 1]) {
      part('thread', gold, ring(sign * w * 0.53), r, q)
      part('thread', gold, ring(sign * w * 0.53), r - 0.035, q)
    }
    // Turned metal hoops. The inner drum remains empty so the document
    // clusters and their connections can be inspected from both sides.
    for (let i = 0; i < count; i++) {
      const a = (i * tau) / count
      const pivot = q.clone().multiply(turn(zAxis, a))
      const angle = (d: number, z: number) => at(d, 0, z, pivot)
      const step = (r * tau) / count
      part('block', accent, angle(r - 0.017, 0), [0.034, step * 1.04, w], pivot)
      const length = i % 10 === 0 ? 0.87 : i % 5 === 0 ? 0.61 : 0.32
      part(
        'block',
        i % 10 === 0 ? ivory : gold,
        angle(r + 0.001, w * (0.46 - length * 0.5)),
        [0.003, i % 10 === 0 ? 0.011 : 0.0045, w * length],
        pivot,
      )
      if (i % (count / 4) === 0) {
        const head = pivot.clone().multiply(turn(yAxis, Math.PI / 2))
        part('drum', gold, angle(r + 0.015, 0), [0.046, 0.046, 0.043], head)
        part('orb', i === 0 ? red : ink, angle(r + 0.036, 0), [0.031, 0.031, 0.018], head)
      }
    }
  }
  band(1.035, bearing, 180)
  band(1.302, horizon, 200)
  const meridian = new Quaternion().setFromEuler(new Euler(-0.7, 1.04, -0.55, 'ZXY'))
  part('ring', gold, zero, 1.107, meridian)
  part('thread', ink, zero, 1.14, meridian)
  // Bearing through the polar endpoints. Do not pierce the information field.
  for (const sign of [-1, 1]) {
    const pivot = bearing.clone().multiply(turn(xAxis, (Math.PI * sign) / 2))
    const along = (d: number) => at(0, sign * d, 0)
    part('drum', gold, along(1.026), [0.024, 0.024, 0.3], pivot)
    part('drum', ink, along(1.076), [0.052, 0.052, 0.066], pivot)
    for (const distance of [1.049, 1.101, 1.119])
      part('drum', gold, along(distance), [0.054, 0.054, 0.009], pivot)
    part('orb', gold, along(1.17), 0.039)
  }
  // Delicate engraved parallels and meridians.
  for (let i = 0; i < 5; i++)
    part('thread', '#bf996d', zero, 0.88, bearing.clone().multiply(turn(yAxis, (Math.PI * i) / 5)))
  for (const y of [-0.53, -0.28, 0, 0.28, 0.53]) {
    part(
      'thread',
      y === 0 ? gold : '#a7bbd5',
      at(0, y, 0),
      Math.sqrt(0.88 ** 2 - y * y),
      bearing.clone().multiply(turn(xAxis, Math.PI / 2)),
    )
  }
  root.scale.setScalar(radius)
  finish()
  return root
}

function instruments(frame: Frame) {
  const root = new Group()
  const { part, finish } = cast(root)
  const { points, view } = frame
  const dense = points.length > 520
  const trace = view === 'trace'
  const tilt = new Quaternion().setFromEuler(new Euler(-0.34, 0.22, 0.26))
  for (const p of points) {
    const pos = V(p),
      a = p.size
    const color = dense && p.id.startsWith('t:') && !p.lost && !p.selected ? '#819bb9' : palette(p)
    if (p.selected) {
      part('ring', p.lost ? red : gold, pos, a * 1.37)
      part(trace ? 'ring' : 'thread', color, pos, a * 1.6)
      if (trace) {
        const axis = new Quaternion().setFromEuler(new Euler(1.18, 0.18, 0.34, 'ZXY'))
        part('ring', p.lost ? red : gold, pos, a * 2.21, axis)
        part('ring', color, pos, a * 2.08, axis)
        for (let i = 0; i < 48; i++) {
          const tilt = turn(zAxis, (i * tau) / 48)
          const at = new Vector3(1.49 * a, 0, 0).applyQuaternion(tilt).add(pos)
          part('block', i % 4 === 0 ? ink : gold, at, [a * (i % 4 === 0 ? 0.16 : 0.095), 0.88, 1], tilt)
        }
      }
    }
    if (p.lost || p.state === 'Unknown') {
      part('ring', color, pos, a)
      part('ring', color, pos, a * 0.78, tilt)
      part('ball', color, pos, a * 0.34)
    } else if (p.kind === 'source') {
      if (trace) {
        for (let k = 0; k < 3; k++) {
          const off = new Vector3(0, k * 0.42 * a, -k * 0.18 * a).applyQuaternion(tilt)
          const slot = pos
            .clone()
            .sub(off)
            .addScaledVector(yAxis, a * 0.42)
          part('block', color, slot, [1.5 * a, 0.31 * a, 1.72 * a], tilt)
          part(
            'block',
            ivory,
            slot.clone().add(new Vector3(0.14, 0, 0.07).multiplyScalar(a).applyQuaternion(tilt)),
            [1.34 * a, 0.15 * a, 1.65 * a],
            tilt,
          )
        }
      } else {
        part('ball', color, pos, a)
        if (!dense || p.selected) part('ring', gold, pos, a * 1.3)
      }
    } else if (p.kind === 'calculation') {
      part('gem', color, pos, a * 1.17, new Quaternion().setFromEuler(new Euler(0.31, -0.72, -0.16)))
      if (trace || p.selected) {
        part('thread', gold, pos, a * 1.12, turn(xAxis, 1.03).premultiply(turn(zAxis, 0.53)))
        part('ring', color, pos, a * 1.17, turn(yAxis, 0.92).premultiply(turn(zAxis, 0.32)))
      }
    } else part(dense ? 'ball' : 'orb', color, pos, a)
  }
  finish()
  return root
}

const unavailable = (p: Member) => p.lost || p.state === 'Conflict' || p.state === 'Unknown'
function arc(p: Member, q: Member, trace: boolean) {
  const { x, y, z } = p
  const u = q.x - x,
    v = q.y - y,
    w = q.z - z
  const bend = trace ? 0.065 : 0.036
  const dz = Math.sqrt(u * u + v * v + w * w) * (trace ? 0.11 : 0.15)
  return (t: number, out: Vector3) => {
    const c = 4 * (1 - t) * t
    return out.set(x + t * u - c * v * bend, y + t * v + c * u * bend, z + t * w + c * dz)
  }
}

// A dependency is a directed wire, not a correlation. Arrows point from the
// supporting record towards the result. Broken inputs interrupt their wires.
function filaments(frame: Frame, active: number) {
  const root = new Group()
  const casts = cast(root)
  const plain: number[] = [],
    lit: number[] = [],
    damaged: number[] = [],
    undetermined: number[] = [],
    substituted: number[] = []
  const trace = frame.view === 'trace',
    dense = frame.edges.length > 384
  const current = active >= 0 ? active : frame.points.findIndex((p) => p.selected)
  const a = new Vector3(),
    b = new Vector3()
  const fan =
    dense && current >= 0
      ? frame.edges.reduce((n, [from, to]) => n + Number(from === current || to === current), 0)
      : 0
  const isBundle = fan > 36
  for (const [from, to] of frame.edges) {
    const p = frame.points[from],
      q = frame.points[to]
    const bright = from === current || to === current
    // A substituted value isn't backed by the old quote. Keep that link
    // only as a dashed reference, distinct from a live proof or a dispute.
    const broken = unavailable(p) || unavailable(q) || q.assumed
    const issue = p.lost || q.lost || p.state === 'Conflict' || q.state === 'Conflict'
    const buf = issue ? damaged : q.assumed ? substituted : broken ? undetermined : bright ? lit : plain
    const steps = dense && (!bright || isBundle) ? 1 : trace ? 32 : 12
    const at = arc(p, q, trace)
    at(0, a)
    for (let i = 1; i <= steps; i++) {
      at(i / steps, b)
      if (!broken || i % 2 === 1) buf.push(a.x, a.y, a.z, b.x, b.y, b.z)
      a.copy(b)
    }
    if (trace && !broken) {
      const turnAt = at(0.54, b).sub(at(0.5, a)).normalize()
      const pointing = new Quaternion().setFromUnitVectors(yAxis, turnAt)
      const m = frame.width < 710 ? 0.72 : 1
      casts.part('point', bright ? ink : '#758aa7', at(0.52, a), [m * 3.1, m * 8.4, m * 3.1], pointing)
    }
  }
  casts.finish()
  for (const [data, color, opacity, width] of [
    [
      plain,
      '#27477a',
      dense ? Math.min(0.16, 3 / Math.sqrt(frame.edges.length)) : active >= 0 ? 0.14 : trace ? 0.58 : 0.34,
      1.15,
    ],
    [lit, '#163fa1', isBundle ? Math.min(0.33, 2.1 / Math.sqrt(fan)) : 1, active >= 0 ? 2.15 : 1.55],
    [damaged, '#b0371b', 0.97, 1.55],
    [undetermined, '#697687', 0.92, 1.5],
    [substituted, ochre, 1, 1.55],
  ] as const) {
    if (!data.length) continue
    if (trace || (data === lit && !isBundle)) {
      const material = new LineMaterial({ color, transparent: true, opacity, depthWrite: false })
      material.linewidth = width
      root.add(new LineSegments2(new LineSegmentsGeometry().setPositions(data), material))
    } else {
      const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(data, 3))
      root.add(
        new LineSegments(
          geometry,
          new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
        ),
      )
    }
  }
  return root
}

// A transient, topologically ordered propagation through *changed* evidence.
// It does not simulate model activity and never delays the actual answer.
function cascade(before: Frame, after: Frame) {
  if (before.view !== 'trace' || after.view !== 'trace' || before.points[0]?.id !== after.points[0]?.id)
    return
  const old = new Map(before.points.map((p) => [p.id, p]))
  const changes = after.points.map((p) => {
    const a = old.get(p.id)
    return a?.detail !== p.detail || a?.state !== p.state
  })
  const routes = after.edges.filter(([from, to]) => changes[from] && changes[to])
  if (!routes.length) return
  const order = after.points.map(() => 0)
  // Registered rules only point to earlier inputs, so the trace is a DAG.
  for (let i = 0; i < order.length; i++) {
    let stable = true
    for (const [from, to] of routes)
      if (order[from] >= order[to]) {
        order[to] = order[from] + 1
        stable = false
      }
    if (stable) break
  }
  const steps = Math.max(...order)
  const paths = routes.map(([a, b]) => ({
    at: arc(after.points[a], after.points[b], true),
    start: order[a] / steps,
    stop: order[b] / steps,
    color: unavailable(after.points[b]) ? red : after.points[b].assumed ? ochre : blue,
  }))
  const drops = new InstancedMesh(new SphereGeometry(3.6, 14, 8), new MeshBasicMaterial(), paths.length)
  drops.frustumCulled = false
  const matrix = new Matrix4(),
    point = new Vector3()
  return {
    before,
    drops,
    draw(t: number) {
      let count = 0
      for (const route of paths) {
        const phase = (t - route.start) / (route.stop - route.start)
        if (phase < 0 || phase > 1) continue
        matrix.makeTranslation(route.at(phase, point))
        drops.setMatrixAt(count, matrix)
        drops.setColorAt(count++, new Color(route.color))
      }
      drops.count = count
      drops.instanceMatrix.needsUpdate = true
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true
    },
  }
}
function dispose(root: Object3D) {
  root.traverse((obj) => {
    if (obj instanceof Mesh || obj instanceof LineSegments) {
      if (obj instanceof InstancedMesh) obj.dispose()
      obj.geometry.dispose()
      obj.material.dispose()
    }
  })
  root.removeFromParent()
}

export type Pose = { yaw: number; pitch: number; scale: number; x: number; y: number }
export type Coordinates = { x: number; y: number; z: number }

// Keep one renderer per visible plate. Entering another case or removing
// evidence rebuilds only the relevant batches; no invisible animation loop.
export function atelier(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) throw new Error('WebGL2 is unavailable.')
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  const scene = new Scene()
  const lens = new OrthographicCamera(0, 1, 1, 0, 1, 4 * layers)
  lens.position.z = layers
  const view = new Group()
  const wheel = new Group()
  const pointer = new Mesh(
    new TorusGeometry(1, 0.038, 6, 64),
    new MeshBasicMaterial({ color: blue, side: DoubleSide }),
  )
  view.add(wheel, pointer)
  scene.add(view)
  let frame: Frame
  let beads = new Group(),
    paths = new Group(),
    mount = new Group()
  let active = -1
  let projected: Coordinates[] = []
  const scratch = new Vector3()
  let change: ReturnType<typeof cascade>
  function replace(d: Frame, animate: boolean) {
    if (change) dispose(change.drops)
    const fresh = frame && animate ? cascade(frame, d) : undefined
    // The scope banner can change the canvas height one frame after a
    // withdrawal. Reproject an in-flight pulse without restarting its clock.
    change = fresh || (change && animate ? cascade(change.before, d) : undefined)
    if (change) wheel.add(change.drops)
    const resize = !frame || d.width !== frame.width || d.height !== frame.height || d.view !== frame.view
    frame = d
    if (resize) {
      const { width: w, height: h } = frame
      renderer.setPixelRatio(Math.min(2, 2400 / Math.max(w, h)))
      renderer.setSize(w, h, false)
      lens.left = -w / 2
      lens.right = w / 2
      lens.top = h / 2
      lens.bottom = -h / 2
      lens.updateProjectionMatrix()
      dispose(mount)
      mount = frame.view === 'plate' ? armature(frame.radius) : new Group()
      wheel.add(mount)
    }
    projected = frame.points.map(() => ({ x: 0, y: 0, z: 0 }))
    dispose(beads)
    beads = instruments(frame)
    wheel.add(beads)
    active = -2
    highlight(-1)
    return fresh ? 'start' : change ? 'continue' : 'idle'
  }
  let adjacent = new Set<number>()
  function highlight(idx: number) {
    if (active === idx) return
    active = idx
    adjacent = idx >= 0 ? connected(frame, idx) : new Set()
    dispose(paths)
    paths = filaments(frame, idx)
    wheel.add(paths)
    pointer.visible = idx >= 0
    if (pointer.visible) {
      const point = frame.points[idx]
      pointer.scale.setScalar(point.size * 1.7 + 2)
      pointer.material.color.set(point.lost ? red : blue)
    }
  }
  function paint(pose: Pose, phase: number) {
    if (change) {
      if (phase >= 1) {
        dispose(change.drops)
        change = undefined
      } else change.draw(Math.max(0, phase))
    }
    view.position.set(pose.x, -pose.y, 0)
    wheel.rotation.set(-pose.pitch, pose.yaw, 0, 'YXZ')
    // The wide horizon ring projects taller as the user tips the globe.
    let scale = pose.scale
    if (frame.view === 'plate') {
      const ny = Math.abs(scratch.copy(normal).applyQuaternion(wheel.quaternion).y)
      const reach = 1.37 * Math.sqrt(Math.max(0, 1 - ny * ny)) + 0.04 * ny
      scale *= Math.min(1, frame.height / (2.03 * frame.radius * reach))
    }
    view.scale.setScalar(scale)
    if (pointer.visible) pointer.position.copy(V(frame.points[active])).applyQuaternion(wheel.quaternion)
    renderer.render(scene, lens)
    for (let i = 0; i < frame.points.length; i++) {
      const p = frame.points[i]
      scratch.set(p.x, p.y, p.z).applyMatrix4(wheel.matrixWorld)
      const spot = projected[i]
      spot.x = scratch.x + frame.width / 2
      spot.y = frame.height / 2 - scratch.y
      spot.z = scratch.z
    }
    return { projected, adjacent }
  }
  function close() {
    dispose(view)
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { replace, highlight, paint, close }
}
