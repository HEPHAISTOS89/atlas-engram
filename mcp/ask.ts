import { readResearch, ask } from './client.ts'
import { writeFile } from 'node:fs/promises'
const [path, question, output] = process.argv.slice(2)
if (!path || !question) throw Error("Usage: node mcp/ask.ts input.atlas.json 'Question' [new.atlas.json]")
const { project, revision, pages, collection } = await readResearch(path)
if (output) await writeFile(output, collection, { flag: 'wx', mode: 0o600 })
console.log(JSON.stringify({ revision, pages, ...ask(project, question) }, null, 2))
