// BERT uncased basic tokenization + greedy longest-prefix WordPiece.
// Handles ordinary prose; user-provided literal special markers are treated as text.
export type Vocabulary = Record<string, number>
export function encode(text: string, vocab: Vocabulary, max = 128) {
  const norm = text
    .slice(0, 6000)
    .replace(/[\u0000\ufffd]/gu, '')
    .replace(/\s/gu, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/(\p{Script=Han})/gu, ' $1 ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/([\p{P}\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e])/gu, ' $1 ')
  const ids = [vocab['[CLS]']]
  for (const word of norm.split(/\s+/).filter(Boolean)) {
    const pieces: number[] = []
    if (word.length > 100) {
      pieces.push(vocab['[UNK]'])
    } else
      for (let start = 0; start < word.length;) {
        let stop = word.length
        let id: number | undefined
        while (stop > start) {
          const sub = (start ? '##' : '') + word.slice(start, stop)
          if (Object.hasOwn(vocab, sub)) {
            id = vocab[sub]
            break
          }
          stop--
        }
        if (id === undefined) {
          pieces.splice(0, pieces.length, vocab['[UNK]'])
          break
        }
        pieces.push(id)
        start = stop
      }
    ids.push(...pieces)
    if (ids.length >= max - 1) break
  }
  return [...ids.slice(0, max - 1), vocab['[SEP]']]
}
export function normalizedMean(data: Float32Array, base: number, count: number, width: number) {
  const vec = new Float32Array(width)
  // L2 normalization cancels the common 1/count factor of the masked mean.
  for (let i = 0; i < count; i++) for (let d = 0; d < width; d++) vec[d] += data[base + i * width + d]
  const norm = Math.hypot(...vec) || 1
  for (let j = 0; j < width; j++) vec[j] /= norm
  return vec
}
