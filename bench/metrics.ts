import { cpus, arch, platform } from 'node:os'
export const environment = () => ({
  node: process.version,
  platform: platform(),
  arch: arch(),
  cpu: cpus()[0]?.model,
})
export const round = (v: number) => Number(v.toFixed(5))
export function distribution(xs: number[]) {
  const asc = xs.toSorted((a, b) => a - b)
  if (!xs.length) throw Error('No observations')
  const pct = (p: number) => round(asc[Math.ceil(p * xs.length) - 1])
  return { n: xs.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1) }
}
export function relevance(gold: Set<string>, ranked: string[], k: number) {
  if (!gold.size || k < 1) throw Error('Positive qrels and k required.')
  const top = [...new Set(ranked)].slice(0, k)
  const hits = top.flatMap((id, i) => (gold.has(id) ? [i + 1] : []))
  const gain = (rs: number[]) => rs.reduce((s, x) => s + 1 / Math.log2(x + 1), 0)
  const ideal = gain(Array.from({ length: Math.min(k, gold.size) }, (_, i) => i + 1))
  return {
    precision: hits.length / k,
    recall: hits.length / gold.size,
    hit: hits.length ? 1 : 0,
    one: hits[0] === 1 ? 1 : 0,
    mrr: hits.length ? 1 / hits[0] : 0,
    ndcg: gain(hits) / ideal,
  }
}
export function mean<T extends Record<string, number>>(rows: T[]) {
  if (!rows.length) throw Error('No metrics')
  return Object.fromEntries(
    Object.keys(rows[0]).map((key) => [key, round(rows.reduce((s, t) => s + t[key], 0) / rows.length)]),
  ) as T
}
