import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const models = JSON.parse(readFileSync('bench/models.json', 'utf8'))
for (const [path, digest] of Object.entries(models)) {
  assert.match(path, /^public\/(?:model|nli|reader)\/[\w.-]+$/)
  const bytes = readFileSync(path)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, 'Corrupt model asset: ' + path)
  console.log('Verified', path, bytes.byteLength)
}
assert.equal(Object.keys(models).filter((x) => x.endsWith('.onnx')).length, 3)
