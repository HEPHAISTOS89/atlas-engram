import type { Evaluation } from '../engine/model.ts'
import { linked } from '../engine/evidence.ts'

type Slot = [number, number]
type Position = { id: string; x: number; y: number; depth: number; index: number }
type Edge = { id: string; from: Position; to: Position }
const orientation = (a: Position, b: Position, c: Position) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
function cost(edges: Edge[], points: Position[]) {
  let score = 0
  for (let i = 0; i < edges.length; i++) {
    const { from: a, to: b } = edges[i]
    const dx = (b.x - a.x) * 1.65,
      dy = b.y - a.y,
      dist2 = dx * dx + dy * dy
    score += dist2
    // A point and the label below it both own space. Crossing either is
    // more expensive than a longer edge. Preserve deterministic tie breaks.
    for (const n of points) {
      if (n === a || n === b) continue
      const x = (n.x - a.x) * 1.65,
        y = n.y - a.y + 4
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / dist2))
      const d = ((x - t * dx) / 14) ** 2 + ((y - t * dy) / 11) ** 2
      if (d < 1) score += (1 - d) * (n.depth ? 11000 : 28000)
    }
    for (let j = 0; j < i; j++) {
      const { from: c, to: d } = edges[j]
      if (
        orientation(a, b, c) * orientation(a, b, d) < 0 &&
        orientation(c, d, a) * orientation(c, d, b) < 0
      )
        score += 8000
    }
  }
  return score
}
function swap(a: Position, b: Position) {
  const { x, y, index } = a
  a.x = b.x
  a.y = b.y
  a.index = b.index
  b.x = x
  b.y = y
  b.index = index
}

// The first two inputs own the center row. Descendant assignments minimize
// edge length and intersections with deterministic local swaps, never a random
// force simulation. The register keeps all records beyond this neighborhood.
export function layout(baseline: Evaluation, id: string, compact: boolean, short: boolean) {
  const slots: Slot[] = compact
    ? [
        [50, 47],
        [18.5, 47],
        [81.5, 47],
        [18.5, 16],
        [81.5, 16],
        [18.5, 80],
        [81.5, 80],
        [50, 12],
        [50, 80],
      ]
    : [
        [50, 46],
        [26, 46],
        [74, 46],
        [21, 19],
        [79, 19],
        [21, 73],
        [79, 73],
        [50, 11],
        [50, 81],
        [7.7, 36],
        [92.3, 36],
        [7.7, 57],
        [92.3, 57],
      ]
  if (short && !compact) slots.splice(9)
  const placed: Position[] = []
  const pending = [{ id, depth: 0 }]
  const seen = new Set([id]),
    links = new Map<string, string[]>()
  // A terminal conclusion displays its exact provenance DAG, not incidental
  // neighboring formulas that happened to cite the same filing.
  const traceOnly = baseline.nodes.get(id)?.rule && !baseline.downstream.has(id)
  for (let cursor = 0; cursor < pending.length && placed.length < slots.length; cursor++) {
    const item = pending[cursor]
    const slot = placed.length,
      [x, y] = slots[slot]
    placed.push({ ...item, x, y, index: slot })
    const n = baseline.nodes.get(item.id)
    const neighbors = linked(baseline, item.id)
    links.set(item.id, neighbors)
    const candidates = traceOnly ? n?.rule?.inputs || n?.sources || [] : neighbors
    for (const next of candidates) {
      if (seen.has(next)) continue
      pending.push({ id: next, depth: item.depth + 1 })
      seen.add(next)
    }
  }
  const edges: Edge[] = []
  for (const from of placed) {
    for (const to of placed) {
      if (from.index >= to.index || !links.get(from.id)?.includes(to.id)) continue
      edges.push({ id: from.id + '::' + to.id, from, to })
    }
  }
  let best = cost(edges, placed)
  for (let round = 0; round < 4; round++) {
    let accepted = false
    for (let i = 3; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i],
          b = placed[j]
        swap(a, b)
        const c = cost(edges, placed)
        if (c < best - 0.001) {
          best = c
          accepted = true
        } else swap(a, b)
      }
    }
    if (!accepted) break
  }
  return { placed, edges }
}

export type OrbitPoint = { id: string; angle: number; radius: number; kind: 'Source' | 'Input' | 'Formula' }
export function overview(e: Evaluation) {
  const points = new Map<string, OrbitPoint>()
  const seen = new Set<string>(),
    list = [...e.nodes.values()]
  const arc = (Math.PI * 2) / Math.max(1, e.available.length)
  for (const [i, d] of e.available.entries()) {
    const angle = -Math.PI / 2 + arc * i
    points.set(d.id, { id: d.id, radius: 1, angle, kind: 'Source' })
    const children = linked(e, d.id).filter((id) => !seen.has(id))
    for (const [j, id] of children.entries()) {
      seen.add(id)
      const offset = arc * ((j + 0.5) / children.length - 0.5) * 0.88
      points.set(id, {
        id,
        angle: angle + offset,
        radius: 0.72 + (children.length > 9 ? (j % 2) * 0.075 : 0),
        kind: 'Input',
      })
    }
  }
  const missing = list.filter((n) => !n.rule && !seen.has(n.id))
  for (const [i, n] of missing.entries())
    points.set(n.id, { id: n.id, angle: (i * Math.PI * 2) / missing.length, radius: 0.56, kind: 'Input' })
  const formulas = list.filter((n) => n.rule)
  for (const [i, n] of formulas.entries())
    points.set(n.id, {
      id: n.id,
      angle: (i * Math.PI * 2) / formulas.length - Math.PI / 2,
      radius: 0.36,
      kind: 'Formula',
    })
  return [...points.values()]
}
