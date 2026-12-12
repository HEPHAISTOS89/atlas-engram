// Geometry is only a wayfinding aid. The evaluator, not a force layout, decides
// which edges exist, which sources are available and which findings have failed.
import type { Evaluation, Status } from '../engine/model.ts'
import { present } from '../engine/evidence.ts'
import { layout } from '../ui/graphLayout.ts'

export type View = 'plate' | 'trace' | 'universe'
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

// The library sculpture is spherical. In the working view the records open
// into a time-ordered orbital atlas: source -> fields -> inferred results.
// Co-supported observations use one cluster but retain every evidence edge.
function orbit(frame: Frame, base: Evaluation, e: Evaluation, focus: string, fieldsOnly: boolean) {
  const { points, radius } = frame
  const plate = frame.view === 'plate'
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
  const crowded = plate && n > 12
  const size = Math.min(1.1, Math.max(0.16, 10 / Math.sqrt(points.length + 22)))
  let index = 0
  for (const observations of records.values()) {
    const doc = points[index]
    const angle = crowded ? index * golden - 1.24 : Math.PI / 2 - (tau * index) / n
    const depth = crowded ? 1 - (2 * (index + 0.5)) / n : 0.42 * Math.sin(angle * 2 + 0.9)
    const ring = plate ? Math.sqrt(1 - depth * depth) : 1
    const c = Math.cos(angle),
      s = Math.sin(angle)
    doc.x = 0.94 * ring * c
    doc.y = 0.94 * ring * s
    doc.z = 0.94 * depth
    doc.size = plate ? Math.max(0.02, 0.061 * size) : Math.max(0.013, Math.min(0.054 * size, 2 / n))
    const spread = Math.min(0.34, (crowded ? 1.28 : 1.8) / Math.sqrt(n))
    observations.forEach((p, j) => {
      const a = golden * j + index
      if (plate) {
        const r = spread * Math.sqrt((j + 0.5) / observations.length)
        const m = 0.735 - 0.065 * Math.sin(j * 2.2)
        const pole = Math.cos(a) * r
        const equator = Math.sin(a) * r
        p.x = m * ring * c - s * equator - c * depth * pole
        p.y = m * ring * s + c * equator - s * depth * pole
        p.z = m * depth + ring * pole
      } else {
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
      }
      p.size = Math.max(0.005, (plate ? 0.032 : 0.028) * size)
    })
    index++
  }
  const central = calculations.filter((p) => !p.selected)
  if (!plate) {
    const sourceOrder = new Map(sources.map((s, i) => [s.id, i]))
    const order = (p: Member) => sourceOrder.get(base.nodes.get(p.id)?.sources[0] || '') ?? n
    central.sort((a, b) => order(a) - order(b))
  }
  const circles = Math.max(1, Math.round(Math.sqrt(central.length / 14)))
  for (const [i, p] of central.entries()) {
    const depth = 1 - (2 * (i + 0.5)) / central.length
    const a = plate ? (i + 1.2) * golden : Math.PI / 2 - (i * tau) / central.length
    const r = plate ? 0.48 * Math.sqrt(1 - depth * depth) : 0.13 + (0.35 * ((i % circles) + 0.5)) / circles
    p.x = Math.cos(a) * r
    p.y = Math.sin(a) * r
    p.z = plate ? 0.46 * depth : 0.23 * Math.cos(a * 3) + ((i % circles) * 0.17) / circles
    p.size = Math.max(0.01, (plate ? 0.041 : 0.032) * size)
  }
  const aspect = plate ? 1 : Math.min(1.6, (frame.width * 0.425) / Math.max(1, radius))
  for (const p of points) {
    if (p.selected) p.size = plate ? 0.082 : Math.max(0.044, p.size)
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
    view === 'plate' ? Math.min(width * 0.337, height * 0.409) : Math.min(width * 0.42, height * 0.42)
  const frame: Frame = { view, width, height, radius, points: [], edges: [] }
  if (view === 'trace') trace(frame, base, e, focus)
  else orbit(frame, base, e, focus, view === 'universe' && fieldsOnly)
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
