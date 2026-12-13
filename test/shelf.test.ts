import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  existsSync,
  statSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { openShelf, provision } from '../engram/shelf.ts'
import { readShelf, readResearch } from '../mcp/client.ts'
import { createHash } from 'node:crypto'
function sandbox(t: { after: (f: () => void) => void }) {
  mkdirSync('work', { recursive: true })
  const folder = mkdtempSync('work/collection-')
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return (name: string) => [join(folder, name + '.db'), join(folder, name + '.atlas-key')] as const
}
function record(id: string, text: string, known = '2025-01-02', valid = '2024-12-31', until = '') {
  return { id, source: { title: 'Report ' + id, known, valid, until, text } }
}
test('Collection identity, read-only opens and sealed source records survive restart', async (t) => {
  const paths = sandbox(t),
    a = paths('a'),
    b = paths('b')
  provision(...a)
  provision(...b)
  assert.throws(() => provision(paths('new')[0], a[1]))
  assert.equal(existsSync(paths('new')[0]), false)
  assert.throws(() => openShelf(a[0], b[1]), /capability/)
  if (process.platform !== 'win32') {
    for (const path of a) assert.equal(statSync(path).mode & 0o777, 0o600)
    chmodSync(a[1], 0o644)
    assert.throws(() => openShelf(...a), /owner-only/)
    chmodSync(a[1], 0o600)
  }
  const alpha = openShelf(...a, true),
    beta = openShelf(...b, true)
  try {
    alpha.append([record('01', 'Côte Émeraude · cloudberry memorandum')])
    beta.append([record('01', 'Separate records on apricot farms')])
    assert.equal(alpha.find('apricot', '2026-01-01').sources.length, 0)
    assert.equal(beta.find('cloudberry', '2026-01-01').sources.length, 0)
    assert.equal(alpha.find('CÔTE E\u0301meraude', '2026-01-01').sources.length, 1)
    assert.throws(
      () => alpha.append([record('02', 'This must roll back.'), record('01', 'Changed silently')]),
      /Conflicting/,
    )
    assert.equal(alpha.count(), 1)
  } finally {
    alpha.close()
    beta.close()
  }
  assert.equal(readFileSync(a[0]).includes('cloudberry'), false)
  const ro = openShelf(...a)
  try {
    assert.throws(() => ro.append([record('03', 'third')]), /Read-only/)
    assert.throws(() => ro.find('cloudberry', '2025-02-30'))
    assert.throws(() => ro.find('', '2025-02-01'))
    assert.throws(() => ro.find('A B C D E F G H I J K L M', '2025-02-01'))
    assert.equal(ro.find('cloudberry', '2026-01-01').sources.length, 1)
  } finally {
    ro.close()
  }
  await assert.rejects(
    readResearch(a[0], 'other.mjs', undefined, { keyFile: a[1], query: 'x', asOf: '2025-01-02' }),
    /fixed bundled/,
  )
})
test('Latest as published wins even if the matching term disappeared or the correction expired', async (t) => {
  const a = sandbox(t)('a')
  provision(...a)
  const writer = openShelf(...a, true)
  try {
    writer.append([
      record('r1', 'Azalea announced.'),
      record('r1', 'Violet instead.', '2025-02-01', '2025-02-10', '2025-03-01'),
    ])
    assert.equal(writer.find('azalea', '2025-01-01').sources.length, 0)
    assert.equal(writer.find('azalea', '2025-02-09').sources.length, 1)
    assert.equal(writer.find('azalea', '2025-02-10').sources.length, 0)
    assert.equal(writer.find('violet', '2025-02-10').sources.length, 1)
    assert.equal(writer.find('azalea', '2025-03-01').sources.length, 0)
    assert.equal(writer.find('violet', '2025-03-01').sources.length, 0)
    writer.append(
      Array.from({ length: 201 }, (_, i) => record(String(i), i < 7 ? 'Seabird set' : 'Lotus set')),
    )
    assert.throws(() => writer.find('set', '2026-01-01'), /200/)
  } finally {
    writer.close()
  }
  await assert.rejects(readShelf(...a, 'set', '2026-01-01'))
  await assert.rejects(readShelf(...a, 'absent', '2026-01-01'), /No matching/)
  const x = await readShelf(...a, 'seabird set', '2026-01-01')
  assert.equal(x.pages, 3)
  assert.equal(x.project.docs.length, 7)
  assert.equal(createHash('sha256').update(x.collection).digest('hex'), x.revision)
})
test('A rejected stream reports its last commit and replay never overwrites an export', (t) => {
  const [db, key] = sandbox(t)('c'),
    file = db + '.ndjson',
    out = db + '.atlas.json'
  const cli = (op: string, ...args: string[]) =>
    spawnSync(process.execPath, ['engram/shelf-cli.ts', op, db, key, ...args], { encoding: 'utf8' })
  const rows = Array.from({ length: 504 }, (_, i) => JSON.stringify(record(String(i), 'Ring ' + i)))
  assert.equal(cli('init').status, 0)
  writeFileSync(file, rows.join('\n') + '\nnot valid json')
  const failed = cli('append', file)
  assert.equal(failed.status, 1)
  assert.match(failed.stderr, /Committed records: 500/)
  writeFileSync(file, rows.join('\n'))
  assert.deepEqual(JSON.parse(cli('append', file).stdout), { added: 4, versions: 504, processed: 504 })
  assert.equal(cli('export', 'ring 503', '2026-01-01', out).status, 0)
  const before = readFileSync(out)
  assert.notEqual(cli('export', 'ring 502', '2026-01-01', out).status, 0)
  assert.deepEqual(readFileSync(out), before)
})
