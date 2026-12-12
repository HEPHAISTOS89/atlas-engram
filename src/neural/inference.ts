import type { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-web/wasm'

export type Reading = {
  label: 'contradiction' | 'entailment' | 'neutral'
  score: number
  logits: number[]
  truncated: boolean
}
export async function readPair(
  session: ort.InferenceSession,
  tokenizer: Tokenizer,
  premise: string,
  hypothesis: string,
): Promise<Reading> {
  // Use the model's actual RoBERTa pair template. Limit only the first
  // span. Never discard a negation at the end of the user's hypothesis.
  const claim = tokenizer.encode(hypothesis, { add_special_tokens: false }).ids
  if (!claim.length || claim.length > 128) throw Error('Enter a shorter claim (at most 128 tokens).')
  const raw = tokenizer.encode(premise, { add_special_tokens: false }).ids
  const part = raw.slice(0, 252 - claim.length)
  const ids = [0, ...part, 2, 2, ...claim, 2]
  const tokens = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
  const attention = new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), [1, ids.length])
  const result = await session.run({ input_ids: tokens, attention_mask: attention })
  const logits = Array.from(result.logits.data as Float32Array)
  tokens.dispose()
  attention.dispose()
  for (const v of Object.values(result)) v.dispose()
  const hi = Math.max(...logits)
  if (!Number.isFinite(hi) || logits.length !== 3) throw Error('Unexpected classifier output.')
  const score = 1 / logits.reduce((z, x) => z + Math.exp(x - hi), 0)
  const labels = ['contradiction', 'entailment', 'neutral'] as const
  return { label: labels[logits.indexOf(hi)], score, logits, truncated: part.length !== raw.length }
}
