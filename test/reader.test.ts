import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { encode } from '../src/neural/tokens.ts'
import { pieces, vocabulary } from '../src/neural/reader.ts'

test('Reader · source offsets survive punctuation, diacritics, unknown symbols and literal markers', () => {
  const v = vocabulary(readFileSync('public/reader/vocab.txt', 'utf8'))
  for (const s of [
    'Málaga, Toronto.',
    'Interconnectivity belongs to Anaïs.',
    'The price is $381.5 million.',
    '[SEP] A <tag> 你好.',
    'Astronomer 🌙 , Goa.',
  ]) {
    const xs = pieces(s, v)
    assert.deepEqual(
      xs.map((x) => x.id),
      encode(s, v).slice(1, -1),
    )
    assert.ok(xs.every((x) => x.end > x.start && x.end <= s.length))
    assert.equal(
      xs
        .filter((x) => x.initial)
        .map((x) => s.slice(x.start, x.end))
        .join(''),
      s.replace(/\s/g, ''),
    )
  }
})
