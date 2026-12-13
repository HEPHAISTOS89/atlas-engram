// Replay against an independently assembled packet, not the sponsor service.
// Pass a UTF-8 file with one question per line. Persist hashes, not the text.
import { readResearch, ask } from '../mcp/client.ts'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const sample = [
  'Which bank sold Schwab shares, saw CET1 increase and reported a decline in adjusted earnings?',
  'Which producer announced a merger of equals, described a top five copper producer and reported production constrained by tailings management?',
  'Which platform initiated a solar power venture while sales of drones doubled?',
]
const extended = process.argv.includes('--with-register')
const input = process.argv.slice(2).find((a) => !a.startsWith('--'))
const questions = input
  ? readFileSync(input, 'utf8')
      .split(/\r?\n/)
      .map((q) => q.trim())
      .filter(Boolean)
  : sample
const { project, revision, pages } = await readResearch(
  extended ? 'work/prize/registered.json' : 'work/prize/index.json',
)
const results = questions.map((q, i) => {
  const r = ask(project, q)
  const id =
    input && questions.length === 30 ? 'FMT'[Math.floor(i / 10)] + ((i % 10) + 1) : 'sample-' + (i + 1)
  const name = r.answer.match(/^Candidate: (.+?)\. Check the excerpts\./)?.[1]
  return {
    id,
    hash: hash(q),
    status: r.status,
    candidate: name ?? null,
    citations: r.citations.length,
    ...(r.status === 'Derived' ? { answer: r.answer, claims: r.statements } : {}),
    receipts:
      name || r.status === 'Derived'
        ? r.citations.map((c) => ({ title: c.title, location: c.locator, hash: hash(c.quote) }))
        : [],
    coverage: name ? r.statements?.map((s) => s.title) : undefined,
  }
})
console.log(
  JSON.stringify(
    {
      source: extended
        ? 'local stdio, six issuer publications plus the Canadian regulator letter, not RBC'
        : 'local stdio, six independent issuer publications, not RBC',
      pages,
      revision,
      docs: project.docs.map((d) => [d.title, d.entries.length]),
      results,
    },
    null,
    2,
  ),
)
