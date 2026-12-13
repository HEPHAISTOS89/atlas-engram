import type { Frame, Member } from './arrangement.ts'

export type Location = { x: number; y: number; z: number }
export type Shelf = { name: string; corners: Location[]; count: number }
// A genuinely shared camera coordinate system. Point positions, translucent
// slices and the DOM labels all use these same anchors.
export function stratify(frame: Frame) {
  const { width: w, height: h, points } = frame
  const lists = new Map<Member['kind'], Member[]>([
    ['source', []],
    ['record', []],
    ['calculation', []],
  ])
  for (const p of points) lists.get(p.kind)!.push(p)
  const rows = [...lists.entries()].filter(([, members]) => members.length)
  const stride = Math.min(h * 0.31, w * 0.28)
  const rx = Math.min(w * 0.32, h * 0.64),
    rz = Math.min(h * 0.28, w * 0.22)
  const skew = 0.53
  const oblique = (x: number, y: number, z: number) => ({
    x: x + skew * z,
    y: y - 0.1 * x + 0.245 * z,
    z: z - 0.33 * x,
  })
  const names = { source: 'Sources', record: 'Reported', calculation: 'Derived' }
  frame.shelves = rows.map(([kind, items], level) => {
    const y = (level - (rows.length - 1) / 2) * stride + h * 0.008
    const n = items.length
    const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt(((n * rx) / Math.max(1, rz)) * 1.55))))
    const rowCount = Math.ceil(n / cols)
    items.forEach((p, i) => {
      const row = Math.floor(i / cols),
        slots = Math.min(cols, n - cols * row)
      const x = rx * ((2 * ((i % cols) + 0.5)) / slots - 1)
      const z = rz * ((2 * (row + 0.5)) / rowCount - 1)
      const cap = points.length <= 36 && w >= 680 ? 12.5 : 10
      const size = Math.max(1.05, Math.min(cap, (rx / cols) * 0.65, (rz / rowCount) * 0.46))
      p.size = p.selected ? Math.max(5, size * 1.35) : size
      Object.assign(p, oblique(x, y + size * 0.37, z))
    })
    return {
      name: names[kind],
      count: n,
      corners: [oblique(-rx, y, -rz), oblique(rx, y, -rz), oblique(rx, y, rz), oblique(-rx, y, rz)],
    }
  })
}

// Walk each direction separately; never highlight an unrelated sibling just
// because some other calculation shares an operand. Cycles terminate.
export function pathway(frame: Frame, i: number) {
  const all = new Set<number>()
  if (i < 0 || i >= frame.points.length) return all
  for (const reverse of [true, false]) {
    const out = new Map<number, number[]>()
    for (const pair of frame.edges) {
      const a = pair[+reverse],
        b = pair[+!reverse]
      const next = out.get(a)
      if (next) next.push(b)
      else out.set(a, [b])
    }
    const seen = new Set([i])
    for (const a of seen) {
      all.add(a)
      for (const b of out.get(a) || []) seen.add(b)
    }
  }
  return all
}
