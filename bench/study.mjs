// Freeze only the public, aggregate fields and the 44 existing public/synthetic
// examples shown by the lab. Never copy arbitrary document results into dist.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const root = process.argv[2]
if (!root) throw Error('node bench/study.mjs EVIDENCE-DIRECTORY')
const loadData = (name) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'))
const pick = (obj, ...names) =>
  Object.fromEntries(
    names.map((n) => {
      assert.ok(Object.hasOwn(obj, n), n)
      return [n, obj[n]]
    }),
  )
const docs = pick(loadData('science'), 'k', 'methods', 'papers', 'queries', 'differencesFromLexical')
const full = loadData('answers')
assert.equal(full.seed, 401)
assert.equal(full.scores.length, 44)
const questions = {
  ...pick(full, 'seed', 'probes'),
  agent: pick(full.agent, 'complete'),
  generated: {
    vectorRAG: pick(full.generated.vectorRAG, 'correct'),
    graphTimeRAG: pick(full.generated.graphTimeRAG, 'correct'),
  },
  scores: full.scores.map((d) => ({
    ...pick(d, 'question', 'id', 'expected'),
    run: pick(d.run, 'answer', 'complete', 'status'),
    rag: pick(d.rag, 'text'),
    withMemory: pick(d.withMemory, 'text'),
  })),
}
const samples = loadData('dossiers')
const summaries = loadData('shelf')
const snapshot = {
  version: '2.2.0-local.1',
  docs,
  questions,
  sentences: pick(loadData('passages'), 'passage', 'nli'),
  rows: pick(loadData('finqa'), 'n', 'methods'),
  filings: pick(loadData('filings'), 'verified', 'documents', 'total'),
  load: pick(loadData('load'), 'runtime', 'scaling', 'pool', 'interrupted'),
  timeline: pick(loadData('chronology'), 'counts'),
  ...pick(loadData('reading'), 'knownPassage', 'retrieved'),
  ownership: pick(samples.checks, 'amountAndEntity', 'removeEachRequiredSource', 'rejectedMutation'),
  archive: {
    ...pick(summaries.contention.at(-1), 'documentsAfter', 'readers', 'writers'),
    ...pick(summaries.stats.at(-1), 'documents', 'lookupMs'),
  },
  tables: pick(loadData('tables'), 'scored', 'audited', 'eligible', 'pages', 'correct', 'negative'),
}
writeFileSync('docs/measurements/local-22.json', JSON.stringify(snapshot, null, 2) + '\n')
