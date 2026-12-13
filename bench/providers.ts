// Exercise the browser ranker with two real, interchangeable local encoders.
// This is a contract test, not a held-out finance benchmark or a provider API.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import * as ort from 'onnxruntime-web/wasm'
import { Tokenizer } from '@huggingface/tokenizers'
import { rank, type VectorProvider } from '../src/neural/provider.ts'
import { normalizedMean } from '../src/neural/tokens.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { cleared, entryKey } from '../src/engine/model.ts'
import { encoder } from './models.ts'

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')
const packet = readFileSync('public/research/held-out.atlas.json')
const docs = parseCollection(packet.toString())
const project = { docs, rules: [] }
const all = evaluate(project)
const cut = evaluate(project, { ...cleared(), known: '2025-02-13', excluded: [docs[0].id] })
const empty = evaluate(project, { ...cleared(), known: '2021-01-01' })
assert.deepEqual(
  cut.available.map((d) => d.known),
  ['2023-02-13', '2024-02-14'],
)
const allowed = new Set(cut.available.flatMap((d) => d.entries.map((_, i) => entryKey(d, i))))
const labels = ['net profit', 'earnings from operations', 'tax charge', 'operating cash flow']
const probes = docs.flatMap((d) =>
  labels.map((field, i) => ({ query: field + ' in ' + d.valid.slice(0, 4), expected: entryKey(d, i) })),
)
assert.equal(new Set(probes.map((p) => p.expected)).size, 20)

const pinned: Record<string, string> = {
  'onnx/encoder_model_quantized.onnx': '968ce399b8dcdfd4c36833db51e9f78f327f7272ee9e2777fc2b3c8693208e90',
  'tokenizer.json': 'd7af4599a1914d04aaf44839418757f40ccca4c78033edeba369484978378335',
  'tokenizer_config.json': '8463612fde6595bf924e405f08192e1c58887e71332db2b9b287052dd3e180e1',
}
function weights(key: string) {
  const b = readFileSync('work/flan/' + key)
  assert.equal(hash(b), pinned[key])
  return b
}
async function flan() {
  const tokenizer = new Tokenizer(
    JSON.parse(weights('tokenizer.json').toString()),
    JSON.parse(weights('tokenizer_config.json').toString()),
  )
  const model = await ort.InferenceSession.create(
    new Uint8Array(weights('onnx/encoder_model_quantized.onnx')),
    {
      executionProviders: ['wasm'],
    },
  )
  const tensor = (ids: number[]) =>
    new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length])
  // The encoder alone, not generated text. Never fall back to another adapter.
  const encode: VectorProvider['encode'] = async (texts, progress) => {
    const rows = []
    for (const text of texts) {
      const ids = tokenizer.encode(text).ids
      assert.ok(ids.length > 0 && ids.length <= 512)
      const input_ids = tensor(ids)
      const attention_mask = tensor(ids.map(() => 1))
      try {
        const { last_hidden_state: result } = await model.run({ input_ids, attention_mask }, [
          'last_hidden_state',
        ])
        try {
          assert.deepEqual(result.dims.slice(0, 2), [1, ids.length])
          rows.push(normalizedMean(result.data as Float32Array, 0, ids.length, result.dims[2]))
        } finally {
          result.dispose()
        }
      } finally {
        input_ids.dispose()
        attention_mask.dispose()
      }
      progress?.(rows.length, texts.length)
    }
    return rows
  }
  return { name: 'FLAN-T5-small, mean pooled', encode, close: () => model.release() }
}

async function check(model: VectorProvider & { close: () => Promise<void> }) {
  const memory = new Map<string, Float32Array>()
  let calls = 0
  let limited = false
  const provider: VectorProvider = {
    name: model.name,
    async encode(texts) {
      calls++
      if (limited) {
        assert.equal(texts.length, 9)
        for (const passage of texts.slice(1)) assert.doesNotMatch(passage, /2021|2024|2025/)
      }
      const fresh = [...new Set(texts.filter((t) => !memory.has(t)))]
      if (fresh.length) (await model.encode(fresh)).forEach((v, i) => memory.set(fresh[i], v))
      return texts.map((t) => memory.get(t)!)
    },
  }
  try {
    const ranks = []
    for (const { query, expected } of probes) {
      const hits = await rank(provider, all, query)
      ranks.push(hits.findIndex((e) => e.id === expected) + 1)
    }
    const { query } = probes.at(-1)!
    const before = await rank(provider, all, query)
    limited = true
    const during = await rank(provider, cut, query)
    assert.ok(during.length && during.every((e) => allowed.has(e.id)))
    const count = calls
    assert.deepEqual(await rank(provider, empty, query), [])
    assert.equal(calls, count)
    limited = false
    assert.deepEqual(await rank(provider, all, query), before)
    const widths = [...new Set([...memory.values()].map((v) => v.length))]
    assert.equal(widths.length, 1)
    return {
      model: model.name,
      dimension: widths[0],
      calls,
      ranks,
      top1: ranks.filter((r) => r === 1).length,
      top3: ranks.filter((r) => r && r <= 3).length,
      restrictedInputs: allowed.size,
      restrictedResults: during.length,
      emptyCalls: 0,
      restored: true,
    }
  } finally {
    memory.clear()
    await model.close()
  }
}
const first = await check({ name: 'MiniLM', ...(await encoder()) })
const second = await check(await flan())
assert.notEqual(first.dimension, second.dimension)
console.log(
  JSON.stringify(
    {
      condition:
        'Same rank() and public Alaska Air packet. Known 5 x 4 paraphrases; 0 = absent, not first.',
      packet: hash(packet),
      mini: hash(readFileSync('public/model/model_quantized.onnx')),
      flan: pinned,
      probes: probes.length,
      providers: [first, second],
    },
    null,
    2,
  ),
)
