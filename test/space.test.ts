import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate } from '../src/engine/evidence.ts'
import { worlds } from '../src/engine/library.ts'
import { cleared } from '../src/engine/model.ts'
import { arrange, connected } from '../src/space/arrangement.ts'

test('3D plate and universe use the graph, never procedural data or edges', () => {
  for (const p of worlds) {
    const e = evaluate(p)
    for (const mode of ['plate', 'universe', 'trace'] as const) {
      const graph = arrange(e, e, p.focus || p.docs[0].id, mode, 910, 543)
      const ids = new Set(graph.points.map((k) => k.id))
      assert.equal(ids.size, graph.points.length)
      if (mode !== 'trace')
        assert.deepEqual(ids, new Set([...e.nodes.keys(), ...e.available.map((d) => d.id)]))
      for (const pt of graph.points) {
        assert.ok([pt.x, pt.y, pt.z, pt.size].every(Number.isFinite))
        assert.ok(Math.abs(pt.x) < 455 && Math.abs(pt.y) < 272 && pt.size > 0)
      }
      const seen = new Set()
      for (const [from, to] of graph.edges) {
        const node = e.nodes.get(graph.points[to].id)!
        const id = graph.points[from].id
        assert.ok((node.rule?.inputs || node.sources).includes(id))
        seen.add(from + ':' + to)
      }
      assert.equal(seen.size, graph.edges.length)
      if (mode !== 'trace')
        assert.equal(
          graph.edges.length,
          [...e.nodes.values()].reduce((n, v) => n + new Set(v.rule?.inputs || v.sources).size, 0),
        )
    }
  }
})

test('3D withdrawal preserves layout, withholds values and marks downstream loss', () => {
  const p = worlds.find((k) => k.id === 'finance')!
  const e = evaluate(p),
    lost = evaluate(p, { ...cleared(), excluded: ['d:2026'] })
  for (const mode of ['universe', 'trace'] as const) {
    const before = arrange(e, e, p.focus, mode, 350, 330)
    const after = arrange(e, lost, p.focus, mode, 350, 330)
    assert.deepEqual(after.edges, before.edges)
    assert.equal(after.points.length, before.points.length)
    after.points.forEach(({ id, x, y, z, lost, detail }, i) => {
      const a = before.points[i]
      assert.deepEqual({ id, x, y, z }, { id: a.id, x: a.x, y: a.y, z: a.z })
      if (lost) assert.equal(detail, e.nodes.get(id)?.rule ? 'Unknown' : 'Unavailable')
    })
    assert.ok(after.points.find((k) => k.selected)?.lost)
    assert.equal(
      connected(
        after,
        after.points.findIndex((k) => k.id === p.focus),
      ).size,
      3,
    )
  }
})

test('12,000 imported entries: no slice by popularity or hidden source duplication', () => {
  const p = worlds.find((k) => k.id === 'finance')!
  const docs = Array.from({ length: 120 }, (_, i) => ({
    ...p.docs[0],
    id: 'doc' + i,
    entries: Array.from({ length: 100 }, (_, j) => ({ ...p.docs[0].entries[0], label: i + ' · ' + j })),
  }))
  const e = evaluate({ docs, rules: [] })
  const g = arrange(e, e, docs[0].id, 'universe', 833, 500)
  assert.equal(g.points.length, 12120)
  assert.equal(g.edges.length, 12000)
  assert.ok(g.points.some((k) => k.z > 60) && g.points.some((k) => k.z < -60))
})

test('Fields lens retains the focused text, dependencies and source edges without changing data', () => {
  const first = worlds.find((w) => w.id === 'finance')!.docs[0]
  const entry = first.entries[0]
  const prose = { ...entry, label: 'Context', value: 'A statement.', prose: true, unit: '' }
  const doc = { ...first, id: 'd:packet', entries: [entry, prose, prose, prose] }
  const input = 't:d:packet/1',
    focus = 't:d:packet/2',
    unused = 't:d:packet/3'
  const e = evaluate({
    docs: [doc],
    rules: [{ id: 'r:agree', label: 'Check', op: 'equal', inputs: [input, input] }],
  })
  const full = arrange(e, e, focus, 'universe', 835, 500)
  const kept = arrange(e, e, focus, 'universe', 835, 500, true)
  assert.equal(full.points.length, 6)
  assert.equal(kept.points.length, 5)
  assert.ok(kept.points.some((p) => p.selected && p.id === focus))
  assert.ok(kept.points.some((p) => p.id === input))
  assert.ok(!kept.points.some((p) => p.id === unused))
  const pairs = (g: typeof full) => g.edges.map(([a, b]) => [g.points[a].id, g.points[b].id])
  assert.deepEqual(
    pairs(kept),
    pairs(full).filter((pair) => !pair.includes(unused)),
  )
  assert.ok(e.nodes.has(unused))
  assert.deepEqual(arrange(e, e, focus, 'universe', 835, 500), full)
})

test('Disclosure cutoff removes future sources and values, not named dependencies', () => {
  const p = worlds.find((p) => p.id === 'finance')!
  const historical = evaluate(p, { ...cleared(), known: '2026-11-02' })
  for (const mode of ['trace', 'universe'] as const) {
    const frame = arrange(historical, historical, p.focus, mode, 910, 543)
    assert.equal(
      frame.points.some((x) => x.id === 'd:2026'),
      false,
    )
    const field = frame.points.find((x) => x.id === 'f:r&d fy2026')
    assert.equal(field?.state, 'Unknown')
    assert.equal(field?.detail, 'Unknown')
    assert.equal(frame.points.find((x) => x.id === p.focus)?.detail, 'Unknown')
  }
})

test('Substitution and dispute are explicit simulations; the graph does not create a source', () => {
  const p = worlds.find((p) => p.id === 'finance')!
  const base = evaluate(p)
  const before = arrange(base, base, p.focus, 'trace', 930, 720)
  const field = 'f:r&d fy2026'
  for (const action of ['replace', 'dispute'] as const) {
    const sim = evaluate(p, { ...cleared(), intervention: { field, action, value: 34550000000 } })
    const changed = arrange(base, sim, p.focus, 'trace', 930, 720)
    assert.deepEqual(changed.edges, before.edges)
    assert.deepEqual(
      changed.points.map((k) => k.id),
      before.points.map((k) => k.id),
    )
    const edited = changed.points.find((k) => k.id === field)!
    const result = changed.points.find((k) => k.id === p.focus)!
    assert.equal(edited.assumed, action === 'replace')
    assert.equal(edited.state, action === 'replace' ? 'Derived' : 'Conflict')
    assert.equal(edited.detail, action === 'replace' ? 'Assumed · $34.55B' : 'Simulated · In dispute')
    assert.equal(result.detail, action === 'replace' ? 'Simulated · No' : 'Simulated · In dispute')
    assert.equal(result.lost, false)
  }
  assert.deepEqual(arrange(base, base, p.focus, 'trace', 930, 720), before)
})
