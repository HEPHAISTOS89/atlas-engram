import { writeFileSync } from 'node:fs'
import { readResearch } from '../mcp/client.ts'
import { cleared } from '../src/engine/model.ts'
import { linkSeries } from '../src/engine/experiments.ts'
import { Journal } from './journal.ts'
import { drain } from './pool.ts'

const [command, path, ...args] = process.argv.slice(2)
if (!path || !['queue', 'drain', 'status', 'result'].includes(command))
  throw Error('Usage: node engram/cli.ts queue|drain|status|result path.sqlite [...]')
const store = new Journal(path)
try {
  if (command === 'queue') {
    const [file, ...questions] = args
    if (!file || !questions.length) throw Error('Supply collection.atlas.json and one or more questions.')
    const { project, revision } = await readResearch(file)
    const jobs = store.submit(linkSeries(project), questions, cleared(), revision)
    console.log(JSON.stringify({ revision, jobs }, null, 2))
  } else if (command === 'drain') {
    const summary = await drain(path, Number(args[0] || 2), 60000, (e) => console.error(JSON.stringify(e)))
    console.log(JSON.stringify({ summary, jobs: store.stats() }, null, 2))
    if (store.stats().some((s) => s.status !== 'complete')) process.exitCode = 1
  } else if (command === 'status') {
    console.log(JSON.stringify(store.stats(), null, 2))
  } else {
    const [id, dest] = args
    const result = store.result(id)
    if (!result) throw Error('Unknown or unfinished job.')
    const text = JSON.stringify({ result, events: store.events(id) }, null, 2)
    if (dest) writeFileSync(dest, text, { flag: 'wx', mode: 0o600 })
    else console.log(text)
  }
} finally {
  store.close()
}
