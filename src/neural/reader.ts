import * as ort from 'onnxruntime-web/wasm'
import type { Vocabulary } from './tokens.ts'

// Offsets are UTF-16 indices into the *unaltered* paragraph. Keep a mapping
// from each normalized word to its source so that the output can only be a
// contiguous slice, never reconstructed, corrected or generated tokens.
type Piece = { id: number; start: number; end: number; initial: boolean }
export function pieces(text: string, vocab: Vocabulary): Piece[] {
  const output: Piece[] = []
  let norm = '',
    start = 0,
    end = 0
  function emit() {
    if (!norm) return
    const ids: number[] = []
    if (norm.length <= 100) {
      for (let a = 0; a < norm.length;) {
        let b = norm.length
        for (; b > a; b--) {
          const token = (a ? '##' : '') + norm.slice(a, b)
          if (Object.hasOwn(vocab, token)) {
            ids.push(vocab[token])
            break
          }
        }
        if (a === b) {
          ids.length = 0
          break
        }
        a = b
      }
    }
    for (const [i, id] of (ids.length ? ids : [vocab['[UNK]']]).entries())
      output.push({ id, start, end, initial: !i })
    norm = ''
  }
  for (const m of text.matchAll(/./gsu)) {
    const c = m[0],
      index = m.index
    if (/\s/u.test(c)) {
      emit()
      continue
    }
    if (/[\p{Cc}\p{Cf}\uFFFD]/u.test(c)) continue
    const punctuation = /[\p{Script=Han}\p{P}\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/u.test(c)
    if (punctuation) emit()
    if (!norm) start = index
    norm += c
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}/gu, '')
    end = index + c.length
    if (punctuation) emit()
  }
  emit()
  return output
}
export function vocabulary(text: string): Vocabulary {
  const words = text.trimEnd().split(/\r?\n/)
  if (words.length !== 30522 || words[101] !== '[CLS]' || words[102] !== '[SEP]')
    throw Error('Invalid reader vocabulary')
  return Object.fromEntries(words.map((w, i) => [w, i]))
}
export type Span = { from: number; to: number; margin: number }
export const minimumMargin = 2.5
const tensor = (ids: number[]) => new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
// The no-answer score is the sum of both CLS logits. Search whole-word
// spans only; no fragments of WordPiece, no span straddling an excerpt.
export async function answerSpan(
  session: ort.InferenceSession,
  vocab: Vocabulary,
  question: string,
  context: string,
): Promise<Span | undefined> {
  const q = pieces(question, vocab)
  const p = pieces(context, vocab)
  if (q.length > 72 || !q.length || !p.length || p.length + q.length + 3 > 512) return
  const base = q.length + 2
  const tokens = [101, ...q.map((x) => x.id), 102, ...p.map((x) => x.id), 102]
  const input_ids = tensor(tokens)
  const token_type_ids = tensor(tokens.map((_, i) => Number(i >= base)))
  const result = await session.run({ input_ids, token_type_ids })
  try {
    const a = result.start_logits.data as Float32Array,
      b = result.end_logits.data as Float32Array
    if (a.length !== tokens.length || b.length !== tokens.length) throw Error('Bad span dimensions')
    let best: Span | undefined
    for (let i = 0; i < p.length; i++) {
      if (!p[i].initial) continue
      for (let j = i; j < Math.min(i + 30, p.length); j++) {
        if (j + 1 < p.length && !p[j + 1].initial) continue
        const margin = a[i + base] + b[j + base] - a[0] - b[0]
        if (!Number.isFinite(margin)) throw Error('Bad reader score')
        if (!best || margin > best.margin) best = { from: p[i].start, to: p[j].end, margin }
      }
    }
    return best && best.margin >= minimumMargin ? best : undefined
  } finally {
    input_ids.dispose()
    token_type_ids.dispose()
    Object.values(result).forEach((v) => v.dispose())
  }
}
