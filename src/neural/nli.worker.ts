import { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { readPair } from './inference.ts'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
ort.env.logLevel = 'error'
let init: Promise<[ort.InferenceSession, Tokenizer]> | undefined
async function prepare(base: string): Promise<[ort.InferenceSession, Tokenizer]> {
  const fetchConfig = async (file: string) => {
    const r = await fetch(base + file)
    if (!r.ok) throw Error('Model files are unavailable. Try again when online.')
    return r.json()
  }
  const [v, c, session] = await Promise.all([
    fetchConfig('tokenizer.json'),
    fetchConfig('tokenizer_config.json'),
    ort.InferenceSession.create(base + 'model_quint8_avx2.onnx', { executionProviders: ['wasm'] }),
  ])
  return [session, new Tokenizer(v, c)]
}
self.onmessage = async ({ data }: { data: { base: string; claim: string; excerpts: string[] } }) => {
  try {
    const [session, tokenizer] = await (init ??= prepare(data.base))
    const readings = []
    for (const excerpt of data.excerpts) {
      readings.push(await readPair(session, tokenizer, excerpt, data.claim))
      postMessage({ progress: readings.length, total: data.excerpts.length })
    }
    postMessage({ readings })
  } catch (err) {
    init = undefined
    postMessage({ error: err instanceof Error ? err.message : 'Classifier unavailable.' })
  }
}
