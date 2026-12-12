import * as ort from 'onnxruntime-web/wasm'
import { encode, normalizedMean, type Vocabulary } from './tokens.ts'
export async function embed(
  phrases: string[],
  session: ort.InferenceSession,
  vocab: Vocabulary,
  memory = new Map<string, Float32Array>(),
  onBatch?: (done: number, total: number) => void,
) {
  const missing = [...new Set(phrases.filter((p) => !memory.has(p)))]
    .map((p) => ({ p, tokens: encode(p, vocab) }))
    .sort((a, b) => a.tokens.length - b.tokens.length)
  for (let i = 0; i < missing.length; i += 8) {
    const batch = missing.slice(i, i + 8)
    const len = batch[batch.length - 1].tokens.length
    const dims = [batch.length, len]
    const ids = new BigInt64Array(len * batch.length),
      mask = new BigInt64Array(ids.length)
    batch.forEach(({ tokens }, j) => {
      ids.set(tokens.map(BigInt), len * j)
      mask.fill(1n, len * j, len * j + tokens.length)
    })
    const inputs: Record<string, ort.Tensor> = {
      input_ids: new ort.Tensor('int64', ids, dims),
      attention_mask: new ort.Tensor('int64', mask, dims),
    }
    if (session.inputNames.includes('token_type_ids'))
      inputs.token_type_ids = new ort.Tensor('int64', new BigInt64Array(ids.length), dims)
    const res = await session.run(inputs)
    const output = res.last_hidden_state
    const features = output.data as Float32Array
    const width = output.dims[2]
    batch.forEach(({ p, tokens }, j) =>
      memory.set(p, normalizedMean(features, j * len * width, tokens.length, width)),
    )
    Object.values(res).forEach((x) => x.dispose())
    Object.values(inputs).forEach((x) => x.dispose())
    onBatch?.(i + batch.length, missing.length)
  }
  const vecs = phrases.map((p) => memory.get(p)!)
  if (memory.size > 600) memory.clear()
  return vecs
}

export function cosine(row: Float32Array, q: Float32Array) {
  let score = 0
  for (let i = 0; i < row.length; i++) score += row[i] * q[i]
  return score
}
