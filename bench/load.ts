// Execute each batch in a clean process: otherwise the RSS high-water mark
// from a previous workload would be attributed to later measurements.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { distribution, environment, round } from './metrics.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { evaluate } from '../src/engine/evidence.ts'
import { index, retrieve } from '../src/engine/search.ts'
import { investigate } from '../src/engine/investigate.ts'
import { cleared, key, makeProject } from '../src/engine/model.ts'
import { Journal } from '../engram/journal.ts'
import { drain } from '../engram/pool.ts'

const scope = { ...cleared(), known: '2026-10-11', valid: '2026-10-11' }
const startCPU = process.cpuUsage(),
  started = performance.now()
const resources = () => {
  const cpu = process.cpuUsage(startCPU)
  return {
    elapsedMs: round(performance.now() - started),
    userMs: cpu.user / 1000,
    systemMs: cpu.system / 1000,
    processPeakBytes: process.resourceUsage().maxRSS * 1024,
    heapUsedBytes: process.memoryUsage().heapUsed,
  }
}
const field = (i: number) => 'Catchment ' + Math.floor(i / 100) + ' sampling station ' + (i % 100)
function corpus(n: number) {
  const width = n > 20000 ? 120 : 100
  const raw = JSON.stringify({
    sources: Array.from({ length: Math.ceil(n / width) }, (_, i) => ({
      title: 'Readings ' + i,
      known: '2026-10-01',
      valid: '2025-12-31',
      text: Array.from({ length: Math.min(width, n - i * width) }, (_, j) => {
        const position = i * width + j
        return field(position) + ': ' + (position + 41) + ' ppm'
      }).join('\n'),
    })),
  })
  const build = () => parseCollection(raw)
  return { build, bytes: Buffer.byteLength(raw) }
}
function series(rounds: number, warmups: number, fn: (i: number) => void) {
  for (let i = 1; i <= warmups; i++) fn(i)
  const samples = []
  for (let i = 0; i < rounds; i++) {
    const start = performance.now()
    fn(i)
    samples.push(performance.now() - start)
  }
  return {
    ...distribution(samples),
    callsPerSecond: round((1000 * samples.length) / samples.reduce((a, b) => a + b, 0)),
  }
}
const task = (i: number, n: number) => {
  const lower = (i * 43) % (n / 2),
    higher = ((i * 73) % (n / 2)) + n / 2
  return {
    question: field(higher) + ' minus ' + field(lower),
    answer: 'Result: ' + (higher - lower).toLocaleString('en-US') + ' ppm',
  }
}
function single(n: number) {
  const { build, bytes } = corpus(n)
  const first = performance.now(),
    p = { ...makeProject('batch', 'Catchment'), docs: build() }
  const ingest = performance.now(),
    e = evaluate(p, scope)
  const graph = performance.now(),
    idx = index(e),
    finish = performance.now()
  assert.equal(e.nodes.size, n)
  const timings = {
    ingestion: series(25, 2, () => build()),
    evaluation: series(25, 2, () => evaluate(p, scope)),
    index: series(25, 2, () => index(e)),
    retrieval: series(240, 5, (i) => {
      const label = field((i * 1741 + 7) % n)
      assert.equal(retrieve(e, label, idx)[0].id, key(label))
    }),
    newInvestigation: series(110, 3, (i) => {
      const probe = task(i, n)
      const r = investigate(p, scope, probe.question)
      assert.equal(r.answer, probe.answer)
      assert.equal(r.cited.length, 2)
    }),
  }
  return {
    records: n,
    docs: p.docs.length,
    bytes,
    coldMs: { parse: round(ingest - first), graph: round(graph - ingest), index: round(finish - graph) },
    timings,
    medianEntriesPerSecond: round((n * 1000) / timings.ingestion.p50),
    ...resources(),
  }
}
async function pool(workers: number, wantsFaults: boolean) {
  const temp = mkdtempSync(join(tmpdir(), 'atlas-batch-'))
  const path = join(temp, 'bench.db')
  try {
    const n = 600,
      load = 120
    const p = { ...makeProject('batch', 'Catchment'), docs: corpus(n).build() }
    const db = new Journal(path)
    const probes = Array.from({ length: load }, (_, i) => task(i, n))
    const start = performance.now()
    const tasks = db.submit(
      p,
      probes.map((x) => x.question),
      scope,
    )
    assert.equal(new Set(tasks).size, load)
    db.close()
    const until = performance.now()
    const faults = new Set<string>()
    const stageTimes: number[] = []
    const interrupts = await drain(path, workers, wantsFaults ? 2500 : 60000, (e) => {
      if (
        wantsFaults &&
        faults.size < 3 &&
        !faults.has(e.job) &&
        e.event === 'claimed' &&
        e.attempt === 1
      ) {
        faults.add(e.job)
        return 'interrupt'
      }
      if (e.event === 'accepted') stageTimes.push(e.ms!)
    })
    const elapsed = performance.now() - start
    const journal = new Journal(path)
    try {
      const stats = journal.stats()
      assert.equal(stats.length, load)
      assert.ok(journal.check())
      let duplicate = 0,
        retried = 0,
        recovered = 0,
        correct = 0,
        verified = 0
      const accepted = new Set<string>()
      const residence: number[] = [],
        service: number[] = []
      for (const [i, id] of tasks.entries()) {
        const run = journal.result(id)
        const events = journal.events(id)
        const first = events.find((e) => e.action === 'started')
        const last = events.at(-1)!
        for (const ev of events.filter((x) => x.action === 'accepted')) {
          const key = id + '-' + ev.task
          if (accepted.has(key)) duplicate++
          accepted.add(key)
        }
        if (events.some((e) => e.action === 'retry')) retried++
        if (!run || !first) continue
        residence.push(Number(last.at) - Number(events[0].at))
        service.push(Number(last.at) - Number(first.at))
        if (run.answer === probes[i].answer && run.cited.length === 2) {
          correct++
          if (faults.has(id)) recovered++
        }
        if (run.steps.at(-1)?.actor === 'Reconciliation') verified++
      }
      return {
        workers,
        load,
        recordsPerProject: n,
        elapsedMs: round(elapsed),
        submitMs: round(until - start),
        jobsPerSecond: round((load * 1000) / elapsed),
        correct,
        verified,
        duplicate,
        accepted: accepted.size,
        workerTerminations: faults.size,
        workerRestarts: interrupts.failures,
        retried,
        recovered,
        stageMs: distribution(stageTimes),
        inQueueThroughCommitMs: distribution(residence),
        firstClaimThroughCommitMs: distribution(service),
        ...resourcesWithoutElapsed(),
      }
    } finally {
      journal.close()
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
function resourcesWithoutElapsed() {
  const { elapsedMs, ...res } = resources()
  return { totalProcessMs: elapsedMs, ...res }
}
function child(kind: string, n: number) {
  const c = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', process.argv[1], kind, String(n)],
    { encoding: 'utf8', timeout: 1800000 },
  )
  if (c.status !== 0) throw c.error || Error(c.stderr)
  console.error('Finished', kind, n)
  return JSON.parse(c.stdout)
}
const [kind, N] = process.argv.slice(2)
const result =
  kind === 'single'
    ? single(Number(N))
    : kind === 'pool' || kind === 'fault'
      ? await pool(Number(N), kind === 'fault')
      : {
          runtime: environment(),
          design:
            'Per size: new Node process, local synthetic text ingestion (no file read), graph evaluation, term indexing, repeated ranked retrieval with a shared index, and new two-field investigations with no reviews. Warmups 2/2/2/5/3. Pool includes serialization, WAL, cold workers, both reviews, verification and commit, no neural model. Queue residence includes other jobs. CPU and peak RSS are process-wide, including workers. Nearest ranks; with 25 samples p99 is the max.',
          scaling: [100, 1000, 10000, 24000].map((n) => child('single', n)),
          pool: [1, 2, 4].map((n) => child('pool', n)),
          interrupted: child('fault', 4),
        }
console.log(JSON.stringify(result, null, 2))
