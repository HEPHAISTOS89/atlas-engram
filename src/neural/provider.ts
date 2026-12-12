import type { Evaluation } from '../engine/model.ts'
import { candidates } from './candidates.ts'
import { cosine } from './embed.ts'

// Provider boundary. The host alone selects the implementation. Documents
// cannot register providers or trigger URLs. The browser build supplies a
// local CPU encoder; there is no credential or provider selector in a file.
export interface VectorProvider {
  readonly name: string
  encode: (texts: string[], onBatch?: (done: number, total: number) => void) => Promise<Float32Array[]>
}
export async function rank(
  provider: VectorProvider,
  e: Evaluation,
  query: string,
  onBatch?: (done: number, total: number) => void,
) {
  const { ids, phrases } = candidates(e, query)
  if (!ids.length) return []
  const [q, ...rows] = await provider.encode([query, ...phrases], onBatch)
  if (!q?.length || rows.length !== ids.length || rows.some((x) => x.length !== q.length))
    throw Error('Invalid embedding batch.')
  for (const v of [q, ...rows]) {
    if (v.length > 4096) throw Error('Invalid embedding dimension.')
    const norm = Math.hypot(...v)
    if (!Number.isFinite(norm) || Math.abs(1 - norm) > 0.001) throw Error('Expected finite unit vectors.')
  }
  return rows
    .map((r, i) => ({ id: ids[i], score: cosine(r, q) }))
    .filter((h) => h.score > 0)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
