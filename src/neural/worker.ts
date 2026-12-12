import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { embed } from './embed.ts'
import type { Vocabulary } from './tokens.ts'
import { rank, type VectorProvider } from './provider.ts'
import { evaluate } from '../engine/evidence.ts'
import type { Project, Scope } from '../engine/model.ts'
ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
ort.env.logLevel = 'error'
const memory = new Map<string, Float32Array>()
let namespace = ''
let session: ort.InferenceSession
let vocab: Vocabulary
type Request = { key: number; base: string; project: Project; scope: Scope; query: string }
async function run({ key, base, project, scope, query }: Request) {
  const start = performance.now()
  try {
    if (namespace !== project.id) {
      namespace = project.id
      memory.clear()
    }
    const e = evaluate(project, scope)
    if (!e.available.length) {
      self.postMessage({ key, ranked: [] })
      return
    }
    const files = e.available.slice(-4).map((d) => d.title)
    self.postMessage({
      key,
      notice: {
        actor: 'Archive filter',
        ms: performance.now() - start,
        detail: e.available.length + ' of ' + e.docs.length + ' sources available for neural search.',
        files,
      },
    })
    let reused = 0,
      encoded = 0
    const provider: VectorProvider = {
      name: 'MiniLM',
      async encode(phrases, onBatch) {
        if (!session) {
          const r = await fetch(base + 'tokenizer.json')
          if (!r.ok) throw Error('Local vocabulary not found')
          vocab = (await r.json()).model.vocab
          session = await ort.InferenceSession.create(base + 'model_quantized.onnx', {
            executionProviders: ['wasm'],
          })
        }
        reused = new Set(phrases.filter((p) => memory.has(p))).size
        encoded = new Set(phrases).size - reused
        return embed(phrases, session, vocab, memory, onBatch)
      },
    }
    const ranked = await rank(provider, e, query, (done, total) =>
      self.postMessage({ key, batch: { done, total } }),
    )
    self.postMessage({ key, ranked, encoded, reused })
  } catch (e) {
    self.postMessage({ key, error: String(e) })
  }
}
let queue = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<Request>) => {
  queue = queue.then(() => run(data))
}
