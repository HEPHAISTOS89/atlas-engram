import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { receipt, checkReceipt } from '../research/receipt.ts'

test('Blind protocol · first record is exclusive, checksummed and independent from labels', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'atlas-blind-'))
  try {
    const questions = join(tmp, 'q.txt'),
      packet = join(tmp, 'p.json'),
      out = join(tmp, 'run.jsonl')
    writeFileSync(questions, 'Coast revenue in 2024?\nCoast revenue in 2029?')
    writeFileSync(
      packet,
      JSON.stringify({
        sources: [
          {
            known: '2025-01-05',
            valid: '2024-12-31',
            entity: 'Coast',
            title: 'Annual report',
            text: 'Revenue FY2024: $120 million',
          },
        ],
      }),
    )
    const r = await receipt(packet, questions, out)
    assert.equal(checkReceipt(out, r.finalHash).questions, 2)
    const original = readFileSync(out, 'utf8')
    assert.ok(!original.includes('Coast revenue in 2024?'))
    await assert.rejects(receipt(packet, questions, out), { code: 'EEXIST' })
    assert.equal(readFileSync(out, 'utf8'), original)
    for (const s of [
      original.replace('"index":0', '"index":1'),
      original.split('\n').slice(0, 4).join('\n'),
    ]) {
      writeFileSync(out, s)
      assert.throws(() => checkReceipt(out, r.finalHash))
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
