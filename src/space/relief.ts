// A cover is an index, not a chart of company performance. Each pin is a
// document, in disclosure order. Height is a smoothed log entry count; adjacent
// peaks share slopes. The full graph never uses terrain to infer a relation.
export type Pin = { x: number; z: number; weight: number }
export const span = 1.43
export const depth = 0.92
export const cap = 120
export function pin(index: number, count: number, entries: number): Pin {
  const r = count === 1 ? 0 : Math.sqrt((index + 0.45) / count)
  const angle = -0.42 + index * Math.PI * (3 - Math.sqrt(5))
  return { x: r * 1.14 * Math.cos(angle), z: r * 0.71 * Math.sin(angle), weight: Math.log2(entries + 1) }
}
export function landscape(points: Pin[]) {
  const w = Math.min(0.35, 0.6 / Math.pow(points.length + 1, 0.41))
  const exponent = -0.5 / (w * w)
  const raw = (x: number, z: number) => {
    let h = 0
    for (const p of points) {
      const dx = x - p.x,
        dz = z - p.z
      const a = dx * 0.91 + 0.29 * dz,
        b = dz * 1.16 - 0.21 * dx
      if ((a * a + b * b) * exponent > -9) h += p.weight * Math.exp((a * a + b * b) * exponent)
    }
    const mask = Math.max(0, (1 - (x / span) ** 8) * (1 - (z / depth) ** 8))
    return h * mask
  }
  const top = Math.max(1, ...points.map((p) => raw(p.x, p.z)))
  return (x: number, z: number) => (0.9 * raw(x, z)) / top
}
export const lift = -0.138
export function project(x: number, h: number, z: number, yaw = 0.53, pitch = 0.53) {
  const u = Math.cos(yaw) * x + Math.sin(yaw) * z
  const v = Math.cos(yaw) * z - Math.sin(yaw) * x
  return {
    x: u,
    y: (h + lift) * Math.cos(pitch) - Math.sin(pitch) * v,
    z: Math.sin(pitch) * (h + lift) + Math.cos(pitch) * v,
  }
}
