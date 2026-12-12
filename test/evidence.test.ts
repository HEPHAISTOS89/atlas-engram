import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  affected,
  compute,
  evaluate,
  linked,
  present,
  provenance,
  visibility,
} from '../src/engine/evidence.ts'
import { cleared, frame, key, makeProject, rewind } from '../src/engine/model.ts'
import type { Finding, Op, Scope } from '../src/engine/model.ts'
import { worlds } from '../src/engine/worlds.ts'
import { asSource, emptyMetadata, parseText } from '../src/engine/ingest.ts'
import { investigate, runState } from '../src/engine/investigate.ts'
import { layout, overview } from '../src/ui/graphLayout.ts'

const [apple, lab, repo, school] = worlds
const asOf = (known: string, valid = '2026-12-11') => ({ ...cleared(), known, valid })
const live = asOf('2026-12-11')
const value = (scope: Scope, id = lab.focus) => evaluate(lab, scope).nodes.get(id)?.value

test('Apple: two original SEC filings support a four-entry comparison; chronology is not leaked', () => {
  const e = evaluate(apple, live)
  assert.equal(e.nodes.get(apple.focus)?.value, 'Yes')
  assert.equal(e.nodes.get(key('R&D FY2026'))?.value, 45765000000)
  assert.equal(present(e.nodes.get('r:rd2026')!), '32.4602%')
  assert.equal(present(e.nodes.get('r:rev2026')!), '15.0598%')
  assert.deepEqual(
    provenance(e, apple.focus).map((ref) => ref.doc),
    ['d:2026', 'd:2025', 'd:2026', 'd:2025'],
  )
  const before = asOf('2026-11-02', '2026-09-26')
  assert.equal(evaluate(apple, before).nodes.get(apple.focus)?.status, 'Unknown')
  const r = investigate(apple, before, apple.question)
  assert.equal(r.status, 'Unknown')
  assert.ok(r.cited.every((c) => c.doc !== 'd:2026'))
  assert.equal(investigate(apple, asOf('2026-11-03', '2026-09-26'), apple.question).status, 'Derived')
})
test('Bitemporal correction: same valid day, opposite conclusions before and after knowledge', () => {
  assert.equal(value(asOf('2025-03-21', '2025-03-20')), 'No')
  assert.equal(value(asOf('2025-04-02', '2025-03-20')), 'No')
  assert.equal(value(asOf('2025-04-03', '2025-03-20')), 'Yes')
  assert.equal(value(asOf('2025-04-03', '2025-03-19')), undefined)
  assert.equal(value(asOf('2025-03-21'), 'r:lift'), 8.5)
  assert.equal(value(asOf('2025-04-03'), 'r:lift'), 12)
  assert.equal(
    value({ ...live, excluded: ['d:cal'] }),
    undefined,
    'the superseded original must not resurrect',
  )
})
test('Exclusive expiry is independent of the disclosure cutoff', () => {
  const d = asSource(parseText('Slots: 14'), {
    ...emptyMetadata(),
    valid: '2025-05-01',
    until: '2025-06-01',
    known: '2025-04-01',
  })
  const state = (valid: string, known: string) => visibility([d], asOf(known, valid)).get(d.id)
  assert.equal(state('2025-05-10', '2025-03-31'), 'Not yet known')
  assert.equal(state('2025-04-30', '2025-04-01'), 'Not yet valid')
  assert.equal(state('2025-05-01', '2025-04-01'), 'Available')
  assert.equal(state('2025-06-01', '2025-04-01'), 'Expired')
})
test('Source loss propagates three hops, affects no unrelated temperature, and is reversible', () => {
  const b = evaluate(lab, live)
  const lost = evaluate(lab, { ...live, excluded: ['d:cal'] })
  assert.deepEqual(
    affected(b, lost)
      .map((x) => x.id)
      .sort(),
    ['f:power b', 'f:film b', 'f:offset correction', 'r:mean', 'r:lift', 'r:root'].sort(),
  )
  assert.equal(lost.nodes.get(lab.focus)?.status, 'Unknown')
  assert.equal(lost.nodes.get('r:temp')?.status, 'Conflict')
  assert.deepEqual(evaluate(lab, live), b)
})
test('Institutional loss requires removing every custodian and every duplicate copy', () => {
  const names = lab.docs.find((d) => d.id === 'd:trialA')!.owners
  const witness = lab.docs.find((d) => d.id === 'd:witness')!.owners
  const a = { ...live, absent: [names[0]] }
  assert.equal(evaluate(lab, a).state.get('d:trialA'), 'Available')
  assert.equal(value({ ...live, absent: names }, key('Power A')), 108)
  assert.equal(value({ ...live, absent: [...names, ...witness] }, key('Power A')), undefined)
})
test('Unknown and conflicting observations block dependent conclusions separately', () => {
  const e = evaluate(lab, live)
  assert.equal(e.nodes.get(key('Sensor cross-check'))?.status, 'Unknown')
  assert.equal(e.nodes.get(key('Chamber temperature'))?.status, 'Conflict')
  assert.equal(e.nodes.get('r:thermal')?.status, 'Conflict')
  assert.equal(e.nodes.get('r:thermal')?.value, undefined)
  assert.equal(e.nodes.get('r:root')?.status, 'Derived')
})
test('Repository duration is calendar days, LTS and Current are distinct milestones', () => {
  const e = evaluate(repo, live)
  assert.equal(e.nodes.get(repo.focus)?.value, 491)
  assert.equal(e.nodes.get('r:lag')?.value, 29)
  assert.equal(e.nodes.get('r:same')?.value, 'Yes')
  assert.equal(provenance(e, repo.focus).length, 4)
})
test('Award: a future-valid booking, correction and unrelated disagreement', () => {
  assert.equal(
    evaluate(school, asOf('2025-06-28', '2025-06-30')).nodes.get(school.focus)?.status,
    'Unknown',
  )
  assert.equal(evaluate(school, asOf('2025-07-04')).nodes.get(school.focus)?.value, 'No')
  const e = evaluate(school, asOf('2025-07-05'))
  assert.equal(e.nodes.get(school.focus)?.value, 'Yes')
  assert.equal(e.nodes.get('r:surplus')?.value, 550)
  assert.equal(e.nodes.get(key('Orientation'))?.status, 'Conflict')
})
test('Frozen frame ignores a later backdated import, while a live answer is invalidated', () => {
  const p = makeProject('p', 'Budget')
  p.docs.push(
    asSource(parseText('Budget: 40 USD'), { ...emptyMetadata(), known: '2026-01-02', valid: '2026-01-01' }),
  )
  const old = frame(p, live),
    run = investigate(p, live, 'Budget')
  p.docs.push(
    asSource(parseText('Budget: 60 USD'), { ...emptyMetadata(), known: '2026-01-02', valid: '2026-01-01' }),
  )
  const current = evaluate(p, live)
  assert.equal(current.nodes.get('f:budget')?.status, 'Conflict')
  assert.equal(runState(current, run), 'Invalidated')
  const historic = evaluate(rewind(p, old), old.scope)
  assert.equal(historic.nodes.get('f:budget')?.value, 40)
  assert.equal(runState(historic, run), 'Current')
})
test('Arithmetic refuses zero denominators, mixed units, incompatible input types and invalid dates', () => {
  const n = (value: number | string, unit = ''): Finding => ({
    id: 'a',
    label: 'a',
    refs: [],
    status: 'Reported',
    value,
    unit,
    reason: '',
    sources: [],
  })
  const calc = (op: Op, a: Finding, b: Finding) =>
    compute({ id: 'r', label: 'r', op, inputs: [a.id, b.id] }, [a, b])
  for (const result of [
    calc('share', n(10), n(0)),
    calc('sum', n(5, 'MW'), n(3, 'mW')),
    calc('change', n(1), n(-1)),
    calc('difference', n('3'), n(1)),
    calc('days', n('2025-02-29'), n('2025-02-27')),
    calc('all', n('Yes'), n('Maybe')),
    calc('sum', n(1e308), n(1e308)),
  ])
    assert.equal(result.status, 'Unknown')
  assert.equal(calc('sum', n(0), n(0)).value, 0)
  assert.equal(calc('ratio', n(0, 'USD'), n(3, 'person')).unit, 'USD / person')
  assert.equal(calc('days', n('2024-03-01'), n('2024-02-28')).value, 2)
})
test('Graph: every visible point belongs to the evidence set and every edge is navigable both ways', () => {
  for (const p of worlds)
    for (const scope of [live, asOf('2025-03-21')]) {
      const e = evaluate(p, scope),
        ids = overview(e).map((a) => a.id)
      assert.deepEqual(new Set(ids), new Set([...e.nodes.keys(), ...e.available.map((d) => d.id)]))
      for (const id of ids) {
        for (const target of linked(e, id)) assert.ok(linked(e, target).includes(id))
        const { edges, placed } = layout(e, id, false, false)
        assert.equal(placed[0].id, id)
        assert.equal(new Set(placed.map((p) => p.index)).size, placed.length)
        assert.equal(new Set(placed.map((p) => p.id)).size, placed.length)
        assert.ok(placed.every((p) => ids.includes(p.id)))
        for (const edge of edges) assert.ok(linked(e, edge.from.id).includes(edge.to.id))
      }
    }
})
