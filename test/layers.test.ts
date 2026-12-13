import test from 'node:test'
import assert from 'node:assert/strict'
import { arrange, type Frame } from '../src/space/arrangement.ts'
import { pathway } from '../src/space/layers.ts'
import { worlds } from '../src/engine/library.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { landscape, pin } from '../src/space/relief.ts'

test('Cover pins belong to the archive. Shelf layout repositions but cannot create dependencies.', () => {
  for (const p of worlds) {
    const x = evaluate(p)
    const args = [x, x, p.focus] as const
    const cover = arrange(...args, 'cover', 800, 400)
    assert.deepEqual(new Set(cover.points.map((t) => t.id)), new Set(x.available.map((d) => d.id)))
    const a = arrange(...args, 'universe', 960, 610)
    const b = arrange(...args, 'plate', 960, 610)
    assert.deepEqual(b.edges, a.edges)
    assert.deepEqual(
      b.points.map((t) => t.id),
      a.points.map((t) => t.id),
    )
    assert.equal(
      b.shelves!.reduce((n, s) => n + s.count, 0),
      b.points.length,
    )
    for (const t of b.points) assert.ok(Number.isFinite(t.x + t.y + t.z))
  }
  const sample = pin(0, 1, 4)
  assert.ok(landscape([sample])(sample.x, sample.z) > landscape([sample])(1.42, 0.9))
})

test('Dependency highlight stops at a shared input, terminates on cycles, rejects unknown points', () => {
  const f = {
    points: Array(6).fill(null),
    edges: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 3],
    ],
  } as Frame
  assert.deepEqual(pathway(f, 2), new Set([0, 1, 2]))
  assert.deepEqual(pathway(f, 4), new Set([0, 1, 3, 4]))
  assert.equal(pathway(f, 6).size, 0)
})
