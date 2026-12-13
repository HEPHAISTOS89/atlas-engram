// Local technical exam for an independently prepared collection. Questions
// are plain lines. The runner neither accepts a key nor reads expected answers.
// A private record contains the answers, not the source passages. Store locally.
import { createHash } from 'node:crypto'
import { closeSync, fsyncSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { ask, readResearch } from '../mcp/client.ts'
import { fingerprint } from './transfer.ts'
const hash = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
export async function receipt(packet: string, questionPath: string, output: string) {
  const file = readFileSync(questionPath)
  const questions = file
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  if (!questions.length || questions.length > 500 || questions.some((q) => q.length > 2000))
    throw Error('Expected 1–500 questions, up to 2,000 characters each.')
  const before = fingerprint().digest
  const expected = hash(readFileSync(packet))
  const fd = openSync(output, 'wx', 0o600)
  let previous = '0'.repeat(64)
  function commit(data: unknown) {
    const body = JSON.stringify({ previous, data })
    previous = hash(body)
    writeFileSync(fd, JSON.stringify({ hash: previous, body: JSON.parse(body) }) + '\n')
    fsyncSync(fd)
  }
  const counts: Record<string, number> = {}
  try {
    commit({
      kind: 'start',
      at: new Date().toISOString(),
      engine: before,
      expected,
      questionFile: hash(file),
      questionCount: questions.length,
    })
    const start = performance.now()
    const { project, pages, revision } = await readResearch(packet)
    if (revision !== expected) throw Error('Collection changed before intake.')
    commit({
      kind: 'ingest',
      pages,
      revision,
      docs: project.docs.length,
      entries: project.docs.reduce((n, d) => n + d.entries.length, 0),
      ms: performance.now() - start,
    })
    for (const [index, question] of questions.entries()) {
      const t = performance.now()
      const r = ask(project, question)
      const citations = r.citations.map((c) => ({
        id: c.id,
        title: hash(c.title),
        location: c.locator,
        quote: hash(c.quote),
        known: c.known,
        valid: c.valid,
      }))
      counts[r.status] = (counts[r.status] || 0) + 1
      commit({
        kind: 'run',
        index,
        question: hash(question),
        answer: r.answer,
        status: r.status,
        citations,
        ms: performance.now() - t,
        stages: r.steps.map((s) => s.actor),
      })
    }
    if (
      before !== fingerprint().digest ||
      expected !== hash(readFileSync(packet)) ||
      hash(file) !== hash(readFileSync(questionPath))
    )
      throw Error('Input or engine changed during test.')
    commit({ kind: 'end', engine: before, counts, at: new Date().toISOString() })
    return { engine: before, revision, questions: questions.length, counts, finalHash: previous }
  } finally {
    closeSync(fd)
  }
}
export function checkReceipt(filename: string, finalHash: string) {
  let previous = '0'.repeat(64)
  let runs = 0
  const lines = readFileSync(filename, 'utf8').trimEnd().split('\n')
  const receipts = lines.map((s) => {
    const r = JSON.parse(s)
    if (r.body.previous !== previous || hash(JSON.stringify(r.body)) !== r.hash)
      throw Error('Receipt mismatch.')
    previous = r.hash
    const d = r.body.data
    if (d.kind === 'run' && d.index !== runs++) throw Error('Order changed.')
    return d
  })
  if (
    receipts[0].kind !== 'start' ||
    receipts[1]?.kind !== 'ingest' ||
    receipts[0].expected !== receipts[1].revision ||
    runs !== receipts[0].questionCount ||
    receipts.length !== runs + 3 ||
    receipts.at(-1)?.kind !== 'end' ||
    receipts.at(-1).engine !== receipts[0].engine ||
    previous !== finalHash
  )
    throw Error('Incomplete or different receipt.')
  return { questions: runs, finalHash: previous }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input, second, third] = process.argv.slice(2)
  if (!input || !second || !third)
    throw Error(
      'Usage: node research/receipt.ts packet.json questions.txt new.jsonl | --verify run.jsonl finalSHA256',
    )
  console.log(
    JSON.stringify(
      input === '--verify' ? checkReceipt(second, third) : await receipt(input, second, third),
      null,
      2,
    ),
  )
}
