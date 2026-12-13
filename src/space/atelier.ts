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
  OrthographicCamera,
  PlaneGeometry,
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
import { shelves } from './shelves.ts'
import { pathway } from './layers.ts'
import { terrain } from './terrain.ts'
import { connected } from './arrangement.ts'
import type { Frame, Member } from './arrangement.ts'

const ochre = '#8b5823',
  blue = '#008574',
  ink = '#143332',
  alloy = '#84ac9f',
  red = '#b73b24',
  ivory = '#eaf4f1'
const xAxis = new Vector3(1, 0, 0),
  yAxis = new Vector3(0, 1, 0)
const turn = (axis: Vector3, a: number) => new Quaternion().setFromAxisAngle(axis, a)
const layers = 10000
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
  // Two rectilinear studio softboxes, a dark horizon and a warm bounce.
  // Work in linear light until the final colour transform.
  float edge=pow(1.-clamp(n.z,0.,1.),3.5);
  float day=max(0.,dot(n,normalize(vec3(-.49,.66,.74))));
  float fresnel=.035+.965*edge;
  vec3 key=normalize(vec3(-.54,.66,.60));
  float head=pow(max(0.,dot(key,r)),55.);
  float door=smoothstep(.33,.39,-r.x)*(1.-smoothstep(.67,.73,-r.x))*
    smoothstep(.13,.23,r.y)*(1.-smoothstep(.73,.79,r.y))*smoothstep(-.12,.05,r.z);
  float ceiling=smoothstep(.47,.53,r.y+.13*r.x)*(1.-smoothstep(.61,.69,r.y+.13*r.x));
  float seam=smoothstep(.80,.84,r.x)*(1.-smoothstep(.88,.92,r.x))*
    smoothstep(-.48,.12,r.y)*smoothstep(-.1,.3,r.z);
  float floorBounce=pow(clamp(-n.y,0.,1.),3.);
  float under=pow(max(0.,dot(n,normalize(vec3(.28,-.68,.61)))),7.);
  vec3 paper=vec3(.92,.98,1.);
  vec3 body=vCol*(.13+day*1.32+.22*max(n.y,0.)+floorBounce*.42+under*1.3);
  body*=.6+.4*smoothstep(-.4,.7,r.y);
  vec3 col=body+vec3(.78,.94,.9)*(.12*under*sqrt(vCol.g)+.03*floorBounce)
    +paper*(.63*head+.36*door+.125*ceiling+.35*seam+fresnel*.55)
    +vCol*(.32*ceiling+.65*edge);
  gl_FragColor = vec4(col, 1.);
  #include <colorspace_fragment>
}`

type Shape = 'point' | 'gem' | 'orb' | 'ball' | 'ring' | 'thread' | 'drum' | 'block'
type Dimensions = [number, number, number]
// A square-cut glass crystal. Keep four sharp points for the derived
// quantity silhouette, and cut the crown to catch the rectangular lights.
function crystal() {
  const coords: number[] = []
  const corner = (j: number, r: number, z: number) => [
    Math.cos((Math.PI * j) / 2) * r,
    Math.sin((Math.PI * j) / 2) * r,
    z,
  ]
  for (let i = 0; i < 4; i++) {
    const a = corner(i, 1, 0),
      b = corner(i + 1, 1, 0),
      c = corner(i, 0.61, 0.37),
      d = corner(i + 1, 0.61, 0.37)
    coords.push(...a, ...b, ...d, ...a, ...d, ...c, ...c, ...d, 0, 0, 0.53, ...b, ...a, 0, 0, -0.74)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(coords, 3))
  g.computeVertexNormals()
  return g
}
const model = {
  point: () => new CylinderGeometry(0, 1, 1, 12),
  gem: crystal,
  orb: () => new SphereGeometry(1, 40, 28),
  ball: () => new SphereGeometry(1, 10, 7),
  ring: () => new TorusGeometry(1, 0.018, 8, 96),
  thread: () => new TorusGeometry(1, 0.0064, 6, 128),
  drum: () => new CylinderGeometry(1, 1, 1, 96).rotateX(Math.PI / 2),
  block: () => new BoxGeometry(1, 1, 1),
}
const V = (p: Member) => new Vector3(p.x, p.y, p.z)

function palette(p: Member) {
  return p.lost || p.state === 'Conflict'
    ? red
    : p.state === 'Unknown'
      ? '#65736c'
      : p.assumed
        ? ochre
        : p.kind === 'source'
          ? ink
          : p.kind === 'calculation'
            ? '#006e5d'
            : blue
}

// Batch graphic primitives by geometry, not by document.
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

function instruments(frame: Frame) {
  const root = new Group()
  const { part, finish } = cast(root)
  // Contact patches are instanced as one draw call; dense archives skip
  // them entirely, so a 12k-point graph still fits the original budget.
  if (frame.shelves && frame.points.length && frame.points.length <= 520) {
    const patch = new PlaneGeometry(1, 1)
    const shade = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      vertexShader: `
        varying vec2 at;
        void main(){at=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
      `,
      fragmentShader: `
        varying vec2 at;
        void main(){gl_FragColor=vec4(.035,.097,.084,.36*exp(-dot(at,at)*22.));}
      `,
    })
    const spots = new InstancedMesh(patch, shade, frame.points.length)
    spots.frustumCulled = false
    const m = new Matrix4()
    frame.points.forEach((p, i) => {
      const u = p.size * 4
      m.set(
        u,
        0.49 * u,
        0,
        p.x + 0.2 * p.size,
        -0.1 * u,
        0.27 * u,
        0,
        p.y - 0.73 * p.size,
        -0.33 * u,
        u,
        1,
        p.z - 1,
        0,
        0,
        0,
        1,
      )
      spots.setMatrixAt(i, m)
    })
    root.add(spots)
  }
  const { points, view } = frame
  const dense = points.length > 520
  const trace = view === 'trace'
  const tilt = new Quaternion().setFromEuler(new Euler(-0.44, 0.32, 0.06))
  for (const p of points) {
    const pos = V(p),
      a = p.size
    const color = dense && p.id.startsWith('t:') && !p.lost && !p.selected ? '#89aaa3' : palette(p)
    if (view === 'cover') {
      const axis = turn(xAxis, 0.53)
      const pin = new Vector3(0, 1, 0).applyQuaternion(axis)
      part(
        'block',
        ink,
        pos.clone().addScaledVector(pin, -0.067 * frame.radius),
        [0.85, frame.radius * 0.14, 0.85],
        axis,
      )
      part('orb', '#066651', pos, a * 1.3)
      part('ring', '#acd1c6', pos, a * 1.42)
      continue
    }
    if (p.selected) {
      part('ring', p.lost ? red : color, pos, a * 1.33)
      part('thread', p.lost ? red : alloy, pos, a * 1.52)
    }
    if (p.lost || p.state === 'Unknown') {
      part('ring', color, pos, a)
      part('ring', color, pos, a * 0.78, tilt)
      part('ball', color, pos, a * 0.34)
    } else if (p.kind === 'source') {
      if (trace || (view === 'plate' && !dense)) {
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
        if (!dense || p.selected) part('ring', alloy, pos, a * 1.3)
      }
    } else if (p.kind === 'calculation') {
      part('gem', color, pos, a * 1.18, new Quaternion().setFromEuler(new Euler(-0.32, 0.23, -0.07)))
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
  const sparseLayers = !!frame.shelves && frame.edges.length <= 48
  const current = active >= 0 ? active : frame.points.findIndex((p) => p.selected)
  const branch = current < 0 || dense ? null : pathway(frame, current)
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
    const bright = branch ? branch.has(from) && branch.has(to) : from === current || to === current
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
    if ((trace || (sparseLayers && bright)) && !broken) {
      const turnAt = at(0.54, b).sub(at(0.5, a)).normalize()
      const pointing = new Quaternion().setFromUnitVectors(yAxis, turnAt)
      const m = frame.width < 710 ? 0.72 : trace ? 1 : 1.12
      casts.part('point', bright ? ink : '#78998f', at(0.52, a), [m * 3.1, m * 8.4, m * 3.1], pointing)
    }
  }
  casts.finish()
  for (const [data, color, opacity, width] of [
    [
      plain,
      '#226256',
      dense
        ? Math.min(0.16, 3 / Math.sqrt(frame.edges.length))
        : sparseLayers
          ? active >= 0
            ? 0.14
            : 0.34
          : active >= 0
            ? 0.12
            : trace
              ? 0.55
              : frame.shelves
                ? 0.17
                : 0.27,
      sparseLayers ? 0.94 : 1.15,
    ],
    [
      lit,
      '#005c50',
      isBundle ? Math.min(0.33, 2.1 / Math.sqrt(fan)) : 1,
      active >= 0 ? 2.35 : trace ? 1.4 : 1.95,
    ],
    [damaged, '#b0371b', 0.97, 1.55],
    [undetermined, '#697687', 0.92, 1.5],
    [substituted, ochre, 1, 1.55],
  ] as const) {
    if (!data.length) continue
    if (trace || sparseLayers || (data === lit && !isBundle) || (data === damaged && !dense)) {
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
  let legend: Coordinates[] = []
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
    }
    dispose(mount)
    mount = frame.view === 'cover' ? terrain(frame) : frame.shelves ? shelves(frame) : new Group()
    wheel.add(mount)
    legend = (d.shelves ?? []).map(() => ({ x: 0, y: 0, z: 0 }))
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
    adjacent = idx >= 0 ? (frame.view === 'trace' ? pathway(frame, idx) : connected(frame, idx)) : new Set()
    dispose(paths)
    paths = filaments(frame, idx)
    wheel.add(paths)
    pointer.visible = idx >= 0
    if (pointer.visible) {
      const point = frame.points[idx]
      pointer.scale.setScalar(point.size * 1.7 + 2)
      pointer.material.color.set(point.lost ? red : frame.view === 'cover' ? '#fafefd' : blue)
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
    // As the real glass planes turn, keep the outer corners in the open
    // space above the count strip. Only the neutral fit changes; zoom and pan
    // remain under user control. The same matrix drives drawing and picking.
    let fit = 1
    if (frame.shelves) {
      for (const shelf of frame.shelves)
        for (const corner of shelf.corners) {
          scratch.set(corner.x, corner.y, corner.z).applyQuaternion(wheel.quaternion)
          fit = Math.min(
            fit,
            Math.max(1, frame.width / 2 - 12) / Math.max(1, Math.abs(scratch.x)),
            Math.max(1, frame.height / 2 - (scratch.y < 0 ? 32 : 14)) / Math.max(1, Math.abs(scratch.y)),
          )
        }
    }
    view.scale.setScalar(pose.scale * fit)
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
    for (const [i, { corners }] of (frame.shelves ?? []).entries()) {
      const { x, y, z } = corners[3]
      scratch.set(x, y, z).applyMatrix4(wheel.matrixWorld)
      legend[i].x = scratch.x + frame.width / 2
      legend[i].y = frame.height / 2 - scratch.y
    }
    return { projected, adjacent, legend }
  }
  function close() {
    dispose(view)
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return { replace, highlight, paint, close }
}
