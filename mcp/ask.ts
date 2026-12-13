import { readLeads } from './read.ts'
import { readResearch, ask } from './client.ts'
import { writeFile } from 'node:fs/promises'
const [path, question, output] = process.argv.slice(2).filter((v) => v !== '--read')
if (!path || !question) throw Error("Usage: node mcp/ask.ts input.atlas.json 'Question' [new.atlas.json]")
const { project, revision, pages, collection } = await readResearch(path)
if (output) await writeFile(output, collection, { flag: 'wx', mode: 0o600 })
const result = ask(project, question)
let unverifiedSpans
if (process.argv.includes('--read')) {
  try {
    unverifiedSpans = await readLeads(result)
  } catch {
    console.error('Reader unavailable. Showing scoped retrieval only.')
  }
}
console.log(JSON.stringify({ revision, pages, ...result, unverifiedSpans }, null, 2))
