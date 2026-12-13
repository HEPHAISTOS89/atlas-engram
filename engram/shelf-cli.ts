// Commands are deliberately explicit: a browser never receives a key or
// accepts a local filesystem path. Export is a plaintext transfer, not backup.
import { createReadStream, writeFileSync } from 'node:fs'
import { openShelf, provision, type Envelope } from './shelf.ts'
import { readShelf, ask } from '../mcp/client.ts'
import { cleared } from '../src/engine/model.ts'

const [op, db, key, ...extra] = process.argv.slice(2)
const help =
  'shelf init DB KEY | append DB KEY FILE.ndjson | export DB KEY TERMS YYYY-MM-DD FILE.atlas.json | ask DB KEY TERMS YYYY-MM-DD QUESTION'
async function main() {
  if (!db || !key) throw Error(help)
  if (op === 'init' && !extra.length) {
    provision(db, key)
    return { created: true }
  }
  if (op === 'append' && extra.length === 1) {
    const shelf = openShelf(db, key, true)
    let added = 0,
      processed = 0,
      bytes = 0,
      pending = '',
      batch: Envelope[] = []
    const flush = () => {
      if (!batch.length) return
      added += shelf.append(batch).added
      processed += batch.length
      batch = []
      bytes = 0
    }
    const ingest = (line: string) => {
      if (!line.trim()) return
      const size = Buffer.byteLength(line)
      if (size > 16 * 1024 * 1024) throw Error('Oversized record.')
      if (bytes + size > 16 * 1024 * 1024 || batch.length === 500) flush()
      bytes += size
      let row
      try {
        row = JSON.parse(line)
      } catch {
        throw Error('Invalid NDJSON.')
      }
      batch.push(row)
    }
    try {
      for await (const chunk of createReadStream(extra[0], { encoding: 'utf8' })) {
        pending += chunk
        let i
        while ((i = pending.indexOf('\n')) >= 0) {
          ingest(pending.slice(0, i))
          pending = pending.slice(i + 1)
        }
        if (pending.length > 16 * 1024 * 1024) throw Error('Oversized record.')
      }
      ingest(pending)
      flush()
      return { processed, added, versions: shelf.count() }
    } catch {
      throw Error(
        'Import stopped. Committed records: ' +
          processed +
          '; new: ' +
          added +
          '. Check the next batch. Replay the corrected file with unchanged IDs and revisions.',
      )
    } finally {
      shelf.close()
    }
  }
  if ((op === 'export' || op === 'ask') && extra.length === 3) {
    const [terms, asOf, destination] = extra
    const { project, collection, revision, pages } = await readShelf(db, key, terms, asOf)
    const scope = {
      revision,
      pages,
      asOf,
      documents: project.docs.length,
      coverage: 'Only the selected records, not the complete archive.',
    }
    if (op === 'export') {
      if (!destination.endsWith('.atlas.json')) throw Error('Use a new .atlas.json path.')
      writeFileSync(destination, collection, { mode: 0o600, flag: 'wx' })
      return { ...scope, plaintextExport: true }
    }
    return { ...scope, result: ask(project, destination, { ...cleared(), known: asOf, valid: asOf }) }
  }
  throw Error(help)
}
try {
  console.log(JSON.stringify(await main(), null, 2))
} catch (e) {
  console.error(e instanceof Error ? e.message : 'Command failed.')
  process.exitCode = 1
}
