import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Journal, MAX_ATTEMPTS } from '../engram/journal.ts'
import { drain } from '../engram/pool.ts'
import { perform } from '../engram/process.ts'
import { financialCase } from '../src/engine/library.ts'
import { cleared } from '../src/engine/model.ts'

const p = financialCase()
const scope = { ...cleared(), known: '2026-11-30', valid: '2026-11-30' }
function setup(t: { after: (fn: () => void) => void }) {
  const temp = mkdtempSync(join(tmpdir(), 'atlas-wal-'))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  return join(temp, 'journal.db')
}
test('Journal · idempotent retries, fenced stale writes, pinned versions, no premature publication', (t) => {
  const path = setup(t)
  const first = new Journal(path)
  const [job, duplicate] = first.submit(p, [p.question, p.question], scope)
  assert.equal(job, duplicate)
  const next = new Journal(path)
  const a = first.claim(25, 1000)!
  assert.equal(next.claim(25, 1024), undefined)
  const b = next.claim(25, 1025)!
  assert.equal(a.job, b.job)
  assert.equal(a.attempt, 1)
  assert.equal(b.attempt, 2)
  assert.equal(first.settle(a, perform(a), 1026), false)
  assert.equal(next.settle(b, perform(b), 1026), true)
  assert.equal(next.settle(b, perform(b), 1026), false)
  assert.equal(first.result(job), undefined)
  const x = first.claim(50, 1030)!,
    y = next.claim(50, 1030)!
  assert.notEqual(x.task, y.task)
  assert.equal(first.settle(x, perform(x), 1035), true)
  assert.equal(first.claim(50, 1036), undefined)
  assert.equal(next.settle(y, perform(y), 1037), true)
  assert.equal(next.result(job), undefined)
  next.close()
  first.close()
  const last = new Journal(path)
  const c = last.claim(30, 1040)!
  assert.equal(c.task, 'verify')
  assert.ok(c.run)
  assert.throws(
    () => perform({ ...c, run: { ...c.run!, answer: 'Unsupported statement' } }),
    /not reproducible/,
  )
  assert.equal(last.settle(c, perform(c), 1041), true)
  const answer = last.result(job)!
  assert.match(answer.answer, /2 of 3/)
  assert.equal(answer.challenges?.length, 2)
  assert.equal(last.events(job).filter((e) => e.action === 'accepted').length, 4)
  assert.equal(last.submit(p, [p.question], scope)[0], job)
  assert.notEqual(last.submit({ ...p, docs: p.docs.slice(0, 5) }, [p.question], scope)[0], job)
  assert.notEqual(last.submit(p, [p.question], { ...scope, known: '2025-01-01' })[0], job)
  assert.equal(last.stats().length, 3)
  assert.ok(last.check())
  last.close()
})
test('Journal · poison tasks stop, batch overflow is atomic and unfinished outputs stay private', () => {
  const journal = new Journal(':memory:')
  const [a] = journal.submit(p, [p.question])
  assert.throws(
    () =>
      journal.submit(
        p,
        Array.from({ length: 512 }, (_, i) => String(i)),
      ),
    /full/,
  )
  assert.equal(journal.stats().length, 1)
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    const t = journal.claim()!
    assert.equal(t.attempt, i)
    assert.equal(journal.settle(t, null), true)
  }
  assert.equal(journal.claim(), undefined)
  assert.equal(journal.result(a), undefined)
  assert.equal(journal.stats()[0].status, 'failed')
  journal.close()
})
test('Journal · actual worker termination, lease takeover, two concurrent coordinators, restart', async (t) => {
  const path = setup(t)
  const db = new Journal(path)
  const { project } = await import('../mcp/client.ts').then((m) =>
    m.readResearch('research/issuers.atlas.json'),
  )
  const jobs = db.submit(
    project,
    [p.question, ...p.tips, 'How much research spending was disclosed in 2040?'],
    scope,
  )
  db.close()
  let terminated = false
  const events: string[] = []
  const [a, b] = await Promise.all(
    [2, 2].map((n) =>
      drain(path, n, 1500, (e) => {
        if (e.event !== 'claimed') return
        if (!terminated) {
          terminated = true
          return 'interrupt'
        }
        events.push(e.job + ':' + e.task + ':' + e.attempt)
      }),
    ),
  )
  assert.equal(a.failures + b.failures, 1)
  const reopened = new Journal(path)
  assert.equal(reopened.stats().length, 5)
  jobs.forEach((id) => {
    assert.ok(reopened.result(id))
    assert.equal(reopened.events(id).filter((r) => r.action === 'accepted').length, 4)
  })
  assert.ok(events.some((key) => key.endsWith(':2')))
  assert.match(reopened.result(jobs[0])!.answer, /2 of 3/)
  assert.equal(reopened.result(jobs[4])!.status, 'Unknown')
  assert.ok(reopened.check())
  reopened.close()
})
