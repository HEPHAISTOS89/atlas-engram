// Geometry is only a wayfinding aid. The evaluator, not a force layout, decides
// which edges exist, which sources are available and which findings have failed.
import { stratify, type Shelf } from './layers.ts'
import type { Evaluation, Status } from '../engine/model.ts'
import { present } from '../engine/evidence.ts'
import { pin, landscape, project, cap, type Pin } from './relief.ts'
import { layout } from '../ui/graphLayout.ts'

export type View = 'cover' | 'plate' | 'trace' | 'universe'
export type Member = {
  id: string
  label: string
  detail: string
  state: Status | 'Source'
  kind: 'source' | 'calculation' | 'record'
  lost: boolean
  assumed: boolean
  selected: boolean
  x: number
  y: number
  z: number
  size: number
}
export type Frame = {
  width: number
  height: number
  radius: number
  pins?: Pin[]
  shelves?: Shelf[]
  points: Member[]
  edges: [number, number][]
  view: View
}

export const tau = 2 * Math.PI
const golden = Math.PI * (3 - Math.sqrt(5))

function member(base: Evaluation, e: Evaluation, focus: string, id: string): Member {
  const doc = base.byId.get(id)
  const original = base.nodes.get(id)
  const current = e.nodes.get(id)
  const lost = doc
    ? e.state.get(id) !== 'Available'
    : original?.value != null && current?.value == null && current?.status !== 'Conflict'
  const assumed = !!current?.hypothetical && !current.rule && current.status === 'Derived'
  const prefix = assumed ? 'Assumed · ' : current?.hypothetical ? 'Simulated · ' : ''
  return {
    id,
    assumed,
    selected: id === focus,
    label: current?.label || doc?.title || original?.label || 'Unknown',
    detail: lost
      ? original?.rule
        ? 'Unknown'
        : 'Unavailable'
      : current
        ? prefix + present(current, true)
        : doc?.format || 'Unknown',
    kind: doc ? 'source' : original?.rule ? 'calculation' : 'record',
    state: current?.status || (doc ? 'Source' : 'Unknown'),
    lost,
    x: 0,
    y: 0,
    z: 0,
    size: 0,
  }
}

// Project the same document anchors as the contour mesh. The preview takes a
// uniform sample for long archives; this limit never applies to retrieval.
function cover(frame: Frame, base: Evaluation, e: Evaluation) {
  const docs = [...e.available].sort((a, b) => a.known.localeCompare(b.known))
  const n = Math.min(cap, docs.length)
  const shown = Array.from(
    { length: n },
    (_, i) => docs[Math.round((i * (docs.length - 1)) / Math.max(1, n - 1))],
  )
  const pins = shown.map((doc, i) => pin(i, n, doc.entries.length))
  const height = landscape(pins)
  frame.pins = pins
  frame.points = shown.map((doc, i) => {
    const p = member(base, e, '', doc.id),
      { x, z } = pins[i]
    const q = project(x, height(x, z) + 0.085, z)
    p.x = q.x * frame.radius
    p.y = q.y * frame.radius
    p.z = q.z * frame.radius
    p.size = Math.max(2.8, frame.radius * (n > 40 ? 0.016 : 0.024))
    p.detail = doc.known + ' · ' + doc.entries.length + (doc.entries.length === 1 ? ' entry' : ' entries')
    return p
  })
}
// In the working view sources occupy sectors in disclosure order.
// Co-supported observations retain every edge to their sources.
function orbit(frame: Frame, base: Evaluation, e: Evaluation, focus: string, fieldsOnly: boolean) {
  const { points, radius } = frame
  const sources = base.available.slice().sort((a, b) => a.known.localeCompare(b.known))
  const records = new Map<string, Member[]>(sources.map((d) => [d.id, []]))
  const calculations: Member[] = []
  for (const doc of sources) {
    const source = member(base, e, focus, doc.id)
    if (!source.lost) source.detail += ' · ' + doc.known
    points.push(source)
  }
  // The optional large-corpus lens changes only geometry. Retain a focused
  // passage and any directly referenced operands; never turn a filtered edge
  // into evidence for a computation.
  for (const [id, n] of base.nodes) {
    if (fieldsOnly && id.startsWith('t:') && id !== focus && !base.downstream.has(id)) continue
    const p = member(base, e, focus, id)
    points.push(p)
    const entries = !n.rule && records.get(n.sources[0])
    ;(entries || calculations).push(p)
  }
  const n = records.size
  const size = Math.min(1.1, Math.max(0.16, 10 / Math.sqrt(points.length + 22)))
  let index = 0
  for (const observations of records.values()) {
    const doc = points[index]
    const angle = Math.PI / 2 - (tau * index) / n
    const depth = 0.42 * Math.sin(angle * 2 + 0.9)
    const c = Math.cos(angle),
      s = Math.sin(angle)
    doc.x = 0.94 * c
    doc.y = 0.94 * s
    doc.z = 0.94 * depth
    doc.size = Math.max(0.013, Math.min(0.054 * size, 2 / n))
    observations.forEach((p, j) => {
      const a = golden * j + index
      // Spread each source's entries across concentric tracks in its own
      // sector. Multi-column statements get deeper tracks, not fake hubs.
      const tracks = Math.max(1, Math.round(Math.sqrt((n * observations.length) / 21)))
      const track = j % tracks
      const tier = Math.floor(j / tracks)
      const slots = Math.ceil((observations.length - track) / tracks)
      const bearing = angle + ((0.5 - (tier + 0.5) / slots) * 0.9 * tau) / n
      const step = 0.53 + (0.34 * (track + 0.5)) / tracks
      p.x = step * Math.cos(bearing)
      p.y = step * Math.sin(bearing)
      p.z = depth * 0.76 + 0.14 * Math.sin(a)
      p.size = Math.max(0.005, 0.028 * size)
    })
    index++
  }
  const central = calculations.filter((p) => !p.selected)
  {
    const sourceOrder = new Map(sources.map((s, i) => [s.id, i]))
    const order = (p: Member) => sourceOrder.get(base.nodes.get(p.id)?.sources[0] || '') ?? n
    central.sort((a, b) => order(a) - order(b))
  }
  const circles = Math.max(1, Math.round(Math.sqrt(central.length / 14)))
  for (const [i, p] of central.entries()) {
    const a = Math.PI / 2 - (i * tau) / central.length
    const r = 0.13 + (0.35 * ((i % circles) + 0.5)) / circles
    p.x = Math.cos(a) * r
    p.y = Math.sin(a) * r
    p.z = 0.23 * Math.cos(a * 3) + ((i % circles) * 0.17) / circles
    p.size = Math.max(0.01, 0.032 * size)
  }
  const aspect = Math.min(1.6, (frame.width * 0.425) / Math.max(1, radius))
  for (const p of points) {
    if (p.selected) p.size = Math.max(0.044, p.size)
    p.x *= radius * aspect
    p.y *= radius
    p.z *= radius
    p.size = Math.max(p.size * radius, 1)
  }
}
function trace(frame: Frame, base: Evaluation, e: Evaluation, focus: string) {
  const { width: w, height: h } = frame
  const compact = w < 710
  const { placed } = layout(base, focus, compact, h < 452)
  for (const { id, x, y, depth, index } of placed) {
    const p = member(base, e, focus, id)
    // The neutral camera must remain label-safe at every zoom-to-fit breakpoint.
    const forks =
      placed.length === 5 && placed[3].depth === 2 && placed[4].depth === 2 && placed[3].x !== placed[4].x
    const xx = forks && depth === 2 ? (x < 50 ? 18 : 82) : x
    const yy = forks && depth !== 0 ? (depth === 1 ? 28 : 67) : y
    p.x = (xx / 100 - 0.5) * w
    p.y = (0.5 - yy / 100) * h
    p.z = depth === 0 ? 0 : 0.105 * Math.min(w, h) * Math.sin(Math.PI * 0.618 * index)
    p.size = p.selected ? (compact ? 17 : 27) : compact ? 9 : p.kind === 'calculation' ? 15 : 13
    frame.points.push(p)
  }
}

export function arrange(
  base: Evaluation,
  e: Evaluation,
  focus: string,
  view: View,
  width: number,
  height: number,
  fieldsOnly = false,
): Frame {
  const radius =
    view === 'cover' ? Math.min(width * 0.277, height * 0.493) : Math.min(width * 0.42, height * 0.42)
  const frame: Frame = { view, width, height, radius, points: [], edges: [] }
  if (view === 'cover') {
    cover(frame, base, e)
    return frame
  }
  if (view === 'trace') trace(frame, base, e, focus)
  else orbit(frame, base, e, focus, fieldsOnly)
  if (view === 'plate') stratify(frame)
  const ids = new Map(frame.points.map((p, i) => [p.id, i]))
  frame.points.forEach((p, to) => {
    const finding = base.nodes.get(p.id)
    if (!finding) return
    for (const input of new Set(finding.rule?.inputs || finding.sources)) {
      const from = ids.get(input)
      if (from !== undefined) frame.edges.push([from, to])
    }
  })
  return frame
}

export function connected(frame: Frame, index: number) {
  const nearby = new Set([index])
  for (const [a, b] of frame.edges) {
    if (a === index) nearby.add(b)
    if (b === index) nearby.add(a)
  }
  return nearby
}
