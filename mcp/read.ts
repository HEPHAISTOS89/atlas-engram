import { readFile } from 'node:fs/promises'
import type { ask } from './client.ts'

// Optional local reading over only the coordinator's scoped quotations.
// A candidate is a literal span, never a promoted status or new fact.
export async function readLeads(result: ReturnType<typeof ask>) {
  if (result.status !== 'Matches' || result.answer.startsWith('Candidate:')) return []
  const passages = result.citations.filter((x) => typeof x.quote === 'string' && x.quote.trim()).slice(0, 6)
  if (!passages.length) return []
  const [ort, { answerSpan, vocabulary }, weights, text] = await Promise.all([
    import('onnxruntime-web/wasm'),
    import('../src/neural/reader.ts'),
    readFile(new URL('../public/reader/reader-int8.onnx', import.meta.url)),
    readFile(new URL('../public/reader/vocab.txt', import.meta.url), 'utf8'),
  ])
  const vocab = vocabulary(text)
  ort.env.wasm.numThreads = 1
  ort.env.logLevel = 'error'
  const session = await ort.InferenceSession.create(new Uint8Array(weights), {
    executionProviders: ['wasm'],
  })
  try {
    const leads = []
    for (const { id, quote } of passages) {
      const span = await answerSpan(session, vocab, result.question, quote)
      if (span && span.from >= 0 && span.from < span.to && span.to <= quote.length)
        leads.push({ ...span, reference: id, span: quote.slice(span.from, span.to) })
    }
    return leads.sort((a, b) => b.margin - a.margin)
  } finally {
    await session.release()
  }
}
