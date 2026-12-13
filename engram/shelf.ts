// Local, bounded-memory retrieval tier. One capability file per collection,
// not a remote authentication service. Neither raw document text nor raw
// search terms are stored in SQLite. Dates, sizes and access patterns are not
// confidential. The archive authority is the local key, not a project name.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, closeSync, openSync, lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { validDate } from '../src/engine/model.ts'
import { parseCollection } from '../src/engine/collection.ts'
import { limits } from '../src/engine/ingest.ts'

export type Envelope = {
  id: string
  source: {
    title: string
    valid: string
    known: string
    until?: string
    text: string
    [key: string]: unknown
  }
}
const tag = (key: Buffer, s: string) => createHmac('sha256', key).update(s).digest()
const tokens = (s: string) => [
  ...new Set(
    s
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) || [],
  ),
]
function checked(path: string) {
  const st = lstatSync(path)
  if (!st.isFile() || st.isSymbolicLink() || (process.platform !== 'win32' && st.mode & 0o077))
    throw Error('Expected owner-only regular files.')
}
export function provision(path: string, keyPath: string) {
  if (existsSync(path) || existsSync(keyPath) || path === keyPath) throw Error('Use new, distinct paths.')
  const key = randomBytes(32)
  const fd = openSync(path, 'wx', 0o600)
  closeSync(fd)
  // Refuse to replace a key or an existing archive, even on a retry.
  writeFileSync(keyPath, key, { mode: 0o600, flag: 'wx' })
  const db = new DatabaseSync(path)
  try {
    db.exec(
      'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN IMMEDIATE; CREATE TABLE identity(checksum BLOB NOT NULL); CREATE TABLE source(seq INTEGER PRIMARY KEY, record BLOB NOT NULL, known TEXT NOT NULL, valid TEXT NOT NULL, expires TEXT NOT NULL, sealed BLOB NOT NULL, UNIQUE(record, known)); CREATE TABLE posting(term BLOB NOT NULL, seq INTEGER NOT NULL REFERENCES source(seq),PRIMARY KEY(term,seq)) WITHOUT ROWID;',
    )
    db.prepare('INSERT INTO identity VALUES(?)').run(tag(key, 'atlas/shelf/1'))
    db.exec('COMMIT')
  } finally {
    key.fill(0)
    db.close()
  }
}
function unpack(key: Buffer, meta: string, ciphertext: Uint8Array) {
  const b = Buffer.from(ciphertext)
  const aes = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12))
  aes.setAAD(Buffer.from(meta))
  aes.setAuthTag(b.subarray(12, 28))
  return Buffer.concat([aes.update(b.subarray(28)), aes.final()]).toString('utf8')
}
function pack(key: Buffer, meta: string, body: string) {
  const nonce = randomBytes(12),
    aes = createCipheriv('aes-256-gcm', key, nonce)
  aes.setAAD(Buffer.from(meta))
  const data = Buffer.concat([aes.update(body, 'utf8'), aes.final()])
  return Buffer.concat([nonce, aes.getAuthTag(), data])
}
function aad(record: Uint8Array, known: string, valid: string, until: string) {
  return [Buffer.from(record).toString('hex'), known, valid, until].join('/')
}
export function openShelf(path: string, keyPath: string, write = false) {
  checked(path)
  checked(keyPath)
  if (lstatSync(keyPath).size !== 32) throw Error('Invalid collection capability')
  const key = readFileSync(keyPath)
  const db = new DatabaseSync(path, { readOnly: !write, timeout: 5000 })
  const secret = tag(key, 'atlas/shelf/sealed/1'),
    postKey = tag(key, 'atlas/shelf/index/1')
  function close() {
    secret.fill(0)
    postKey.fill(0)
    db.close()
  }
  try {
    const row = db.prepare('SELECT checksum FROM identity').get()
    if (!row || !timingSafeEqual(tag(key, 'atlas/shelf/1'), row.checksum as Uint8Array))
      throw Error('Invalid collection capability')
    db.exec('PRAGMA trusted_schema=OFF;PRAGMA temp_store=MEMORY;PRAGMA cache_size=-16384;')
    if (write) db.exec('PRAGMA synchronous=FULL')
  } catch (e) {
    close()
    throw e
  } finally {
    key.fill(0)
  }
  const previous = db.prepare('SELECT sealed FROM source WHERE record=? AND known=?')
  const add = write
    ? db.prepare('INSERT INTO source(record,known,valid,expires,sealed) VALUES(?,?,?,?,?)')
    : undefined
  const index = write ? db.prepare('INSERT INTO posting VALUES(?,?)') : undefined
  function append(batch: Envelope[]) {
    if (!add || !index) throw Error('Read-only archive.')
    if (!batch.length || batch.length > 500) throw Error('Use batches of 1–500 records.')
    db.exec('BEGIN IMMEDIATE')
    let added = 0,
      postings = 0,
      bytes = 0
    try {
      for (const { id, source } of batch) {
        if (typeof id !== 'string' || !id.trim() || id.length > 180)
          throw Error('Missing or oversized stable record id.')
        const raw = JSON.stringify(source)
        if (!raw || (bytes += Buffer.byteLength(raw)) > 16 * 1024 * 1024)
          throw Error('Batch exceeds 16 MiB.')
        const [doc] = parseCollection(JSON.stringify({ sources: [source] }))
        const record = tag(postKey, 'record/' + id)
        const meta = aad(record, doc.known, doc.valid, doc.until || '')
        const old = previous.get(record, doc.known)
        if (old) {
          let exact = false
          try {
            exact = unpack(secret, meta, old.sealed as Uint8Array) === raw
          } catch {
            /* same revision with different metadata */
          }
          if (!exact) throw Error('Conflicting data for the same id and publication date.')
          continue
        }
        const values = tokens([source.title, source.entity || '', source.text].join(' '))
        if (values.length > 20000) throw Error('More than 20,000 distinct terms. Split the source.')
        const seq = add.run(
          record,
          doc.known,
          doc.valid,
          doc.until || '',
          pack(secret, meta, raw),
        ).lastInsertRowid
        for (const s of values) index.run(tag(postKey, 'term/' + s), seq)
        postings += values.length
        added++
      }
      db.exec('COMMIT')
      return { added, postings }
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function find(query: string, asOf: string) {
    if (typeof query !== 'string' || query.length > 500 || typeof asOf !== 'string' || !validDate(asOf))
      throw Error('Provide a short selector and a YYYY-MM-DD date.')
    const keys = tokens(query)
    if (!keys.length || keys.length > 12) throw Error('Enter 1–12 search terms.')
    const args = keys.map((t) => tag(postKey, 'term/' + t))
    // Apply the revision rule over the entire visible collection, not just
    // matching rows. A correction may no longer contain the queried term.
    // Start from the most selective posting, not a materialized UNION of
    // every match for every term. Capped estimates are a cost hint only.
    const estimate = db.prepare(
      'SELECT COUNT(*) AS n FROM (SELECT seq FROM posting WHERE term=? LIMIT 512)',
    )
    const sorted = args
      .map((t) => ({ t, n: Number(estimate.get(t)!.n) }))
      .sort((a, b) => a.n - b.n)
      .map((o) => o.t)
    const and = sorted
      .slice(1)
      .map(() => ' AND EXISTS(SELECT 1 FROM posting p WHERE p.term=? AND p.seq=hits.seq)')
      .join('')
    const sql =
      'SELECT s.record,s.known,s.valid,s.expires,s.sealed FROM posting hits CROSS JOIN source s ON s.seq=hits.seq WHERE hits.term=?' +
      and +
      " AND s.known<=? AND s.valid<=? AND (s.expires='' OR s.expires>?) AND NOT EXISTS(SELECT 1 FROM source r WHERE r.record=s.record AND r.known>s.known AND r.known<=? AND r.valid<=?) ORDER BY hits.seq LIMIT 201"
    const sources: Envelope['source'][] = []
    let bytes = 0
    for (const r of db.prepare(sql).iterate(...sorted, asOf, asOf, asOf, asOf, asOf)) {
      if (sources.length === 200) throw Error('More than 200 matches. Refine the selector.')
      const body = unpack(
        secret,
        aad(r.record as Uint8Array, r.known as string, r.valid as string, r.expires as string),
        r.sealed as Uint8Array,
      )
      if ((bytes += Buffer.byteLength(body) + 1) > limits.bytes - 16)
        throw Error('Result too large. Refine the selector.')
      const source = JSON.parse(body)
      const found = new Set(tokens([source.title, source.entity || '', source.text].join(' ')))
      if (keys.some((k) => !found.has(k))) throw Error('Index does not match document.')
      sources.push(source)
    }
    const packet = JSON.stringify({ sources })
    if (sources.length) parseCollection(packet)
    const revision = createHash('sha256').update(packet).digest('hex')
    return { revision, sources }
  }
  const count = () => Number(db.prepare('SELECT count(*) AS n FROM source').get()!.n)
  return { find, append, count, close }
}
