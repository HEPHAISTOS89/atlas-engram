// Scales the real disk-backed archive, not an array of repeated references.
// node bench/shelf.ts [120000] — deterministic synthetic filings, no network.
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fork, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { openShelf, provision } from '../engram/shelf.ts'
import { readShelf } from '../mcp/client.ts'
const script = fileURLToPath(import.meta.url)
const [mode, dir, rawSize, rawID] = process.argv.slice(2)
const ref = (i: number) => 'W' + String(i).padStart(8, '0')
function row(i: number) {
  return {
    id: ref(i),
    source: {
      title: 'Notice ' + ref(i),
      known: '2025-03-03',
      valid: '2024-12-31',
      text:
        'Project ' +
        ref(i) +
        ' is a subsidiary of Group ' +
        (i % 103) +
        '.\nAnnual reports for region R' +
        (i % 19) +
        ' are archived with the controller.',
    },
  }
}
function percentiles(a: number[]) {
  const b = [...a].sort((x, y) => x - y)
  const p = (k: number) => Number(b[Math.ceil(k * a.length) - 1].toFixed(3))
  return { n: a.length, p50: p(0.5), p95: p(0.95), p99: p(0.99), max: p(1) }
}
const paths = (base: string) => [join(base, 'index.db'), join(base, 'test.atlas-key')] as const
function read(s: ReturnType<typeof openShelf>, size: number, i: number) {
  const n = (i * 4663 + 137) % size
  const start = performance.now()
  const r = s.find(ref(n) + ' controller', '2026-01-01')
  assert.equal(r.sources.length, 1)
  assert.equal(r.sources[0].title, row(n).source.title)
  return performance.now() - start
}
if (mode === 'writer' || mode === 'reader') {
  const id = +rawID,
    size = +rawSize,
    startRSS = process.memoryUsage().rss
  const archive = openShelf(...paths(dir), mode === 'writer')
  process.send!('ready')
  await once(process, 'message')
  const times: number[] = []
  const started = Date.now()
  if (mode === 'reader') {
    for (let i = 0; i < 200; i++) times.push(read(archive, size, i + id * 211))
  } else {
    for (let start = 0; start < 400; start += 50) {
      const batch = Array.from({ length: 50 }, (_, i) => row(size + 400 * id + i + start))
      const t = performance.now()
      assert.equal(archive.append(batch).added, 50)
      times.push(performance.now() - t)
    }
  }
  const ended = Date.now()
  archive.close()
  process.send!({ mode, times, started, ended, startRSS, peakRssKiB: process.resourceUsage().maxRSS })
  process.disconnect!()
} else if (mode === 'crash') {
  const s = openShelf(...paths(dir), true)
  const interrupted = {
    get id(): string {
      return process.exit(77)
    },
    source: row(42).source,
  }
  s.append([row(+rawSize), interrupted])
  throw Error('Crash test did not execute.')
} else {
  const size = Number(mode || 120000)
  if (!Number.isInteger(size) || size < 20000 || size > 1000000)
    throw Error('Pass an integer in [20000, 1000000].')
  mkdirSync('work', { recursive: true })
  const folder = mkdtempSync('work/shelf-')
  const [db, key] = paths(folder)
  const stats: object[] = [],
    contention: object[] = []
  try {
    provision(db, key)
    let n = 0
    for (const limit of [1000, 10000, size]) {
      const a = openShelf(db, key, true)
      const begin = performance.now(),
        previous = n
      let postings = 0
      while (n < limit) {
        const batch = Array.from({ length: Math.min(500, limit - n) }, (_, i) => row(n + i))
        const saved = a.append(batch)
        assert.equal(saved.added, batch.length)
        n += saved.added
        postings += saved.postings
      }
      const writeMs = performance.now() - begin
      assert.equal(a.count(), n)
      a.close()
      const r = openShelf(db, key)
      const times = Array.from({ length: 100 }, (_, i) => read(r, n, i))
      assert.throws(() => r.find('controller', '2025-12-31'), /200/)
      r.close()
      stats.push({
        documents: n,
        added: n - previous,
        postings,
        appendAndIndexMs: Math.round(writeMs),
        docsPerSecond: Math.round((1000 * (n - previous)) / writeMs),
        dbBytes: statSync(db).size,
        lookupMs: percentiles(times),
        peakRssKiB: process.resourceUsage().maxRSS,
      })
    }
    const crash = spawnSync(process.execPath, [script, 'crash', folder, String(n)], { timeout: 20000 })
    assert.equal(crash.status, 77)
    const restart = openShelf(db, key, true)
    assert.equal(restart.count(), n)
    assert.equal(restart.find(ref(n), '2026-01-01').sources.length, 0)
    assert.equal(restart.append([row(n - 1)]).added, 0)
    restart.close()
    type Report = { mode: string; times: number[]; started: number; ended: number; peakRssKiB: number }
    for (const readers of [1, 2, 4, 8]) {
      const writers = 2
      const roles = [...Array<string>(readers).fill('reader'), ...Array<string>(writers).fill('writer')]
      const participants = roles.map((role, i) => {
        const p = fork(script, [role, folder, String(n), String(role === 'reader' ? i : i - readers)], {
          stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
          timeout: 60000,
        })
        let result: Report | undefined
        const ready = new Promise<void>((resolve, reject) => {
          p.on('message', (v) => {
            if (v === 'ready') resolve()
            else result = v as Report
          })
          p.once('exit', () => reject(Error('Child died before scheduling')))
          p.once('error', reject)
        })
        const done = once(p, 'exit').then(([code]) => {
          assert.equal(code, 0)
          assert.ok(result)
          return result
        })
        return { p, ready, done }
      })
      await Promise.all(participants.map((p) => p.ready))
      participants.forEach(({ p }) => p.send('start'))
      const results = await Promise.all(participants.map((p) => p.done))
      const by = (role: string) => results.filter((r) => r.mode === role)
      const duration = Math.max(...results.map((r) => r.ended)) - Math.min(...results.map((r) => r.started))
      const overlap = Math.min(...results.map((r) => r.ended)) - Math.max(...results.map((r) => r.started))
      assert.ok(overlap > 0)
      const times = (role: string) => by(role).flatMap((r) => r.times)
      const r = openShelf(db, key)
      n += writers * 400
      assert.equal(r.count(), n)
      for (let i = n - 800; i < n; i++) assert.equal(r.find(ref(i), '2026-01-01').sources.length, 1)
      r.close()
      contention.push({
        readers,
        writers,
        documentsAfter: n,
        durationMs: duration,
        concurrentMs: overlap,
        readMs: percentiles(times('reader')),
        batch50WriteMs: percentiles(times('writer')),
        readsPerSecond: Math.floor((1000 * times('reader').length) / duration),
        maxChildRssKiB: Math.max(...results.map((r) => r.peakRssKiB)),
      })
    }
    const pin = await readShelf(db, key, ref(n - 1), '2026-01-01')
    assert.equal(pin.project.docs[0].title, row(n - 1).source.title)
    console.log(
      JSON.stringify(
        {
          engine: 'Engram Shelf / SQLite WAL / AES-GCM records',
          node: process.version,
          platform: process.platform,
          cpu: process.arch,
          synthetic: true,
          fixture:
            'Two-line 1-of-N notices. Selector uses exact key and a common token. Single local volume. No network.',
          stats,
          contention,
          checks: {
            queries: 300 + 15 * 200,
            committedWritesChecked: 3200,
            crashBeforeCommit: 'rolled back',
            replayAdded: 0,
            overBroad: 'refused',
            mcpLastDocument: ref(n - 1),
          },
        },
        null,
        2,
      ),
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
