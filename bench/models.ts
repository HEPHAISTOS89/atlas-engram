import { readFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web/wasm'
import { Tokenizer } from '@huggingface/tokenizers'
import { embed } from '../src/neural/embed.ts'
import { readPair } from '../src/neural/inference.ts'

ort.env.wasm.numThreads = 1
ort.env.logLevel = 'error'
const model = (name: string) =>
  ort.InferenceSession.create(new Uint8Array(readFileSync(name)), { executionProviders: ['wasm'] })
const json = (name: string) => JSON.parse(readFileSync(name, 'utf8'))
const tokens = (path: string) =>
  new Tokenizer(json(path + '/tokenizer.json'), json(path + '/tokenizer_config.json'))

export async function encoder() {
  const session = await model('public/model/model_quantized.onnx')
  const vocab = json('public/model/tokenizer.json').model.vocab
  return { encode: (phrases: string[]) => embed(phrases, session, vocab), close: () => session.release() }
}
export async function nli() {
  const session = await model('public/nli/model_quint8_avx2.onnx')
  const tokenizer = tokens('public/nli')
  return {
    read: (premise: string, claim: string) => readPair(session, tokenizer, premise, claim),
    close: () => session.release(),
  }
}

const int64 = (ids: number[]) => new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
const clean = (r: Record<string, ort.Tensor>) => Object.values(r).forEach((t) => t.dispose())
// Standalone local generative baseline; the product never downloads these
// weights, and generated tokens cannot enter the ATLAS evidence store.
export async function t5() {
  const tokenizer = tokens('work/flan')
  const enc = await model('work/flan/onnx/encoder_model_quantized.onnx')
  const dec = await model('work/flan/onnx/decoder_model_quantized.onnx')
  async function generate(input: string, limit = 32) {
    const seq = tokenizer.encode(input).ids
    const tokens = seq.length <= 512 ? seq : [...seq.slice(0, 511), 1]
    const source = { input_ids: int64(tokens), attention_mask: int64(tokens.map(() => 1)) }
    const encoded = await enc.run(source)
    const answer = [0]
    try {
      for (let turn = 0; turn < limit; turn++) {
        const input_ids = int64(answer)
        const decoded = await dec.run(
          {
            input_ids,
            encoder_attention_mask: source.attention_mask,
            encoder_hidden_states: encoded.last_hidden_state,
          },
          ['logits'],
        )
        const { data, dims } = decoded.logits
        const logits = data as Float32Array
        const size = dims[2],
          base = logits.length - size
        let best = 0
        for (let i = 1; i < size; i++) if (logits[base + i] > logits[base + best]) best = i
        clean(decoded)
        input_ids.dispose()
        if (best === 1) break
        answer.push(best)
      }
      return {
        text: tokenizer.decode(answer.slice(1), { skip_special_tokens: true }).trim(),
        input: tokens.length,
        output: answer.length - 1,
        truncated: seq.length > 512,
      }
    } finally {
      clean(source)
      clean(encoded)
    }
  }
  return { generate, close: () => Promise.all([enc.release(), dec.release()]) }
}
