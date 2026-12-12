import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { answerSpan, vocabulary } from './reader.ts'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
ort.env.logLevel = 'error'
self.onmessage = async ({ data }: { data: { base: string; question: string; quotes: string[] } }) => {
  try {
    const { base, question, quotes } = data
    if (quotes.length > 6) throw Error('Reader queue full.')
    const [session, vocab] = await Promise.all([
      ort.InferenceSession.create(base + 'reader-int8.onnx', { executionProviders: ['wasm'] }),
      fetch(base + 'vocab.txt')
        .then((r) => r.text())
        .then(vocabulary),
    ])
    const spans = []
    for (const quote of quotes) {
      spans.push(await answerSpan(session, vocab, question, quote))
      postMessage({ progress: spans.length })
    }
    await session.release()
    postMessage({ spans })
  } catch {
    postMessage({ error: 'Reader unavailable.' })
  }
}
