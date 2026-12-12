// Durable local job log. Multiple processes may share one private database
// on the same machine. Never put the WAL on a shared network filesystem.
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import { closeSync, lstatSync, openSync } from 'node:fs'
import { cleared, frame, validDate, type Project, type Scope, type Run } from '../src/engine/model.ts'
import type { Review } from '../src/engine/review.ts'

type Task = 'inquiry' | 'withdrawal' | 'chronology' | 'verify'
type Payload = Run | Review
type Ticket = { job: string; task: Task; fence: string; attempt: number; expiry: number }
export type Work = Ticket & {
  project: Project
  scope: Scope
  question: string
  run?: Run
  withdrawal?: Review
  chronology?: Review
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export const MAX_ATTEMPTS = 3
const MAX_ACTIVE = 512
const schema = `
CREATE TABLE IF NOT EXISTS corpus(
  digest TEXT PRIMARY KEY,
  upstream TEXT NOT NULL,
  payload TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS inquiry(
  id TEXT PRIMARY KEY,
  revision TEXT NOT NULL REFERENCES corpus(digest),
  question TEXT NOT NULL,
  lens TEXT NOT NULL,
  created INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','complete','failed')),
  finished INTEGER
) STRICT;
CREATE TABLE IF NOT EXISTS task(
  job TEXT NOT NULL REFERENCES inquiry(id),
  task TEXT NOT NULL CHECK(task IN ('inquiry','chronology','withdrawal','verify')),
  attempt INTEGER NOT NULL DEFAULT 0,
  token TEXT,
  lease INTEGER NOT NULL DEFAULT 0,
  output TEXT,
  PRIMARY KEY(job,task)
) STRICT;
CREATE INDEX IF NOT EXISTS ready ON task(lease,job) WHERE output IS NULL;
CREATE TABLE IF NOT EXISTS event(
  seq INTEGER PRIMARY KEY,
  job TEXT NOT NULL REFERENCES inquiry(id),
  task TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  at INTEGER NOT NULL,
  action TEXT NOT NULL
) STRICT;
PRAGMA user_version=1;`

export class Journal {
  private db: DatabaseSync
  constructor(path: string) {
    if (path !== ':memory:') {
      // A confidential local store, not a service accepting arbitrary paths.
      try {
        closeSync(openSync(path, 'wx', 0o600))
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
      const st = lstatSync(path)
      if (!st.isFile() || (process.platform !== 'win32' && (st.mode & 0o077) !== 0))
        throw Error('Expected a private regular file (permissions 0600).')
    }
    this.db = new DatabaseSync(path, { timeout: 5000 })
    try {
      const version = this.db.prepare('PRAGMA user_version').get()!.user_version
      if (version !== 0 && version !== 1) throw Error('Unsupported journal version.')
      if (
        version === 0 &&
        this.db.prepare("SELECT 1 FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' LIMIT 1").get()
      ) {
        // Concurrent initialization may have finished since the version read.
        if (this.db.prepare('PRAGMA user_version').get()!.user_version !== 1)
          throw Error('Not an empty ATLAS database.')
      }
      this.db.exec(
        'PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;',
      )
      this.atomic(() => this.db.exec(schema))
    } catch (e) {
      this.db.close()
      throw e
    }
  }
  close() {
    this.db.close()
  }
  private atomic<T>(job: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = job()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  private record(t: Pick<Ticket, 'job' | 'task' | 'attempt'>, action: string, at: number) {
    this.db
      .prepare('INSERT INTO event(job,task,attempt,at,action) VALUES(?,?,?,?,?)')
      .run(t.job, t.task, t.attempt, at, action)
  }
  submit(project: Project, questions: string[], scope: Scope = cleared(), upstream = 'local') {
    const qs = questions.map((s) => s.trim())
    if (!qs.length || qs.length > MAX_ACTIVE || qs.some((q) => !q || q.length > 2000))
      throw Error('Expected 1–512 non-empty questions, at most 2,000 characters each.')
    const pinned = frame(project, scope).scope
    if (![pinned.valid, pinned.known, ...(pinned.recorded ? [pinned.recorded] : [])].every(validDate))
      throw Error('Invalid date')
    const lens = JSON.stringify(pinned)
    const data = JSON.stringify({ ...project, runs: [], snapshots: [] })
    if (Buffer.byteLength(data) > 64 * 1024 * 1024) throw Error('Archive too large.')
    const revision = hash(JSON.stringify([upstream, hash(data)]))
    const now = Date.now()
    return this.atomic(() => {
      this.db.prepare('INSERT OR IGNORE INTO corpus VALUES(?,?,?)').run(revision, upstream, data)
      let room =
        MAX_ACTIVE -
        Number(this.db.prepare("SELECT COUNT(*) AS n FROM inquiry WHERE status='pending'").get()!.n)
      return qs.map((question) => {
        const job = hash(JSON.stringify(['atlas-engram/2', revision, question, lens]))
        const result = this.db
          .prepare("INSERT OR IGNORE INTO inquiry VALUES(?,?,?,?,?,'pending',NULL)")
          .run(job, revision, question, lens, now)
        if (result.changes) {
          if (--room < 0) throw Error('Queue full. Finish outstanding inquiries before submitting more.')
          this.db.prepare("INSERT INTO task(job,task) VALUES(?,'inquiry')").run(job)
          this.record({ job, task: 'inquiry', attempt: 0 }, 'queued', now)
        }
        return job
      })
    })
  }
  claim(leaseMs = 60000, now = Date.now()): Work | undefined {
    if (!Number.isSafeInteger(leaseMs) || leaseMs <= 0 || leaseMs > 300000)
      throw Error('Invalid lease duration.')
    const ticket = this.atomic(() => {
      for (;;) {
        const row = this.db
          .prepare(
            `SELECT t.job,t.task,t.attempt FROM task t JOIN inquiry i ON t.job=i.id
          WHERE i.status='pending' AND t.output IS NULL AND t.lease<=?
          ORDER BY i.created, t.job, t.task LIMIT 1`,
          )
          .get(now) as undefined | Pick<Ticket, 'job' | 'task' | 'attempt'>
        if (!row) return
        if (row.attempt >= MAX_ATTEMPTS) {
          this.fail(row, now)
          continue
        }
        const fence = randomUUID(),
          expiry = now + leaseMs
        const next = { ...row, attempt: row.attempt + 1, fence, expiry }
        this.db
          .prepare('UPDATE task SET token=?,lease=?,attempt=? WHERE job=? AND task=?')
          .run(fence, expiry, next.attempt, row.job, row.task)
        this.record(next, row.attempt ? 'retry' : 'started', now)
        return next
      }
    })
    if (!ticket) return
    // Large reads and inference never hold the write lock.
    const row = this.db
      .prepare(
        'SELECT c.payload,i.lens,i.question FROM inquiry i JOIN corpus c ON c.digest=i.revision WHERE i.id=?',
      )
      .get(ticket.job) as Record<string, string>
    const parts = this.db
      .prepare('SELECT task,output FROM task WHERE job=? AND output IS NOT NULL')
      .all(ticket.job)
    return {
      ...ticket,
      project: JSON.parse(row.payload),
      scope: JSON.parse(row.lens),
      question: row.question,
      ...Object.fromEntries(
        parts.map((r) => [r.task === 'inquiry' ? 'run' : String(r.task), JSON.parse(String(r.output))]),
      ),
    }
  }
  private fail(t: Pick<Ticket, 'job' | 'task' | 'attempt'>, now: number) {
    this.db.prepare("UPDATE inquiry SET status='failed',finished=? WHERE id=?").run(now, t.job)
    this.record(t, 'exhausted', now)
  }
  settle(t: Ticket, answer: Payload | null, now = Date.now()) {
    const body = answer === null ? null : JSON.stringify(answer)
    return this.atomic(() => {
      const r = this.db
        .prepare(
          `UPDATE task SET output=?,token=NULL,lease=0 WHERE job=? AND task=? AND token=? AND lease>? AND
         output IS NULL AND EXISTS(SELECT 1 FROM inquiry WHERE id=? AND status='pending')`,
        )
        .run(body, t.job, t.task, t.fence, now, t.job)
      if (!r.changes) return false // lost lease; no stale or duplicate completion
      if (body === null) {
        this.record(t, 'fault', now)
        if (t.attempt >= MAX_ATTEMPTS) this.fail(t, now)
        return true
      }
      this.record(t, 'accepted', now)
      const schedule = (task: Task) =>
        this.db.prepare('INSERT INTO task(job,task) VALUES(?,?)').run(t.job, task)
      if (t.task === 'inquiry') {
        schedule('chronology')
        schedule('withdrawal')
      } else if (t.task === 'verify') {
        this.db.prepare("UPDATE inquiry SET status='complete',finished=? WHERE id=?").run(now, t.job)
      } else if (!this.db.prepare('SELECT 1 FROM task WHERE job=? AND output IS NULL').get(t.job)) {
        schedule('verify')
      }
      return true
    })
  }
  result(id: string): Run | undefined {
    const r = this.db
      .prepare(
        "SELECT output FROM task JOIN inquiry ON job=id WHERE task='verify' AND id=? AND status='complete'",
      )
      .get(id)
    if (!r) return
    return JSON.parse(String(r.output))
  }
  stats() {
    return this.db
      .prepare(
        `SELECT i.id,i.revision,i.status,i.created,i.finished,COUNT(t.task) AS stages,
      SUM(t.attempt) AS attempts FROM inquiry i JOIN task t ON t.job=i.id GROUP BY i.id ORDER BY i.created,i.id`,
      )
      .all()
  }
  events(job: string) {
    return this.db.prepare('SELECT seq,task,attempt,at,action FROM event WHERE job=? ORDER BY seq').all(job)
  }
  check() {
    return this.db.prepare('PRAGMA quick_check').get()!.quick_check === 'ok'
  }
}
