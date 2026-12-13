// Compare every numeric observation (not just the selected target values)
// on the pre-existing twenty report files. This is a compatibility check,
// not an accuracy score. Only hashes and counts leave the local workspace.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { parseText } from '../src/engine/ingest.ts'
import { filings, loadSources } from './filings.ts'
import { inputs } from './reports.ts'
import { digest, fingerprint, targets } from './transfer.ts'
import { later } from './new-sector.ts'
import { basis } from './basis.ts'
import { frozen } from './frozen.ts'
import { release } from './release.ts'
import { travel } from './travel.ts'

const root = process.argv[2] ?? 'work'
const manifest = {
  field: inputs,
  transfer: filings,
  blind: [...targets, ...later, basis[0], ...frozen, ...release, travel],
}
const records: Record<string, { hash: string; fields: unknown[][] }> = {}
for (const [folder, docs] of Object.entries(manifest)) {
  const dir = join(root, folder)
  for (const source of docs) {
    const [s] = await loadSources(dir, [source])
    const entries = parseText(s.text, s.format === 'PDF' ? 'PDF' : 'Text', s.title, {
      entity: s.entity,
    }).entries
    records[source.file] = {
      hash: digest(join(dir, source.file)),
      fields: entries
        .filter((r) => typeof r.value === 'number')
        .map((r) => [r.label, r.value, r.unit, r.locator]),
    }
  }
}
const before = '264c5aa014ceef18f5df5ce9f3f03ab23052ca4ceeef4100f049b3c996550658'
const after = createHash('sha256')
  .update(JSON.stringify(records, null, 2) + '\n')
  .digest('hex')
const reports = Object.entries(records).map(([file, { hash, fields }]) => ({
  file,
  sha256: hash,
  numeric: fields.length,
}))
console.log(
  JSON.stringify(
    {
      engine: fingerprint().digest,
      before,
      after,
      total: reports.reduce((n, r) => n + r.numeric, 0),
      reports,
    },
    null,
    2,
  ),
)
assert.equal(after, before, 'Numeric fields or report bytes differ from the pre-change snapshot')
