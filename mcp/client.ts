// Pull from a trusted stdio server. No shell, network fallback, URL fetches,
// recursive tool use, or executable instructions read from the corpus.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { makeProject, cleared } from '../src/engine/model.ts'
import type { Project, Scope } from '../src/engine/model.ts'
import { investigate } from '../src/engine/investigate.ts'
import { parseCollection } from '../src/engine/collection.ts'
const server = fileURLToPath(new URL('source.mjs', import.meta.url))
export async function readResearch(path: string, program = server) {
  const child = spawn(process.execPath, [program, path], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { PATH: process.env.PATH },
  })
  let received = 0
  const maxBytes = 32 * 1024 * 1024
  child.stdout.on('data', (b) => {
    received += b.length
    if (received > maxBytes) child.kill('SIGKILL')
  })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  const it = lines[Symbol.asyncIterator]()
  const timer = setTimeout(() => child.kill('SIGKILL'), 15000)
  // Keep stream errors from terminating the host if the upstream disappears.
  child.stdin.on('error', () => child.kill())
  let id = 0
  const send = (o: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  async function request(method: string, params: object) {
    send({ id: ++id, method, params })
    for (;;) {
      const line = await it.next()
      if (line.done || received > maxBytes)
        throw Error('MCP server stopped responding or exceeded the byte limit.')
      const msg = JSON.parse(line.value)
      if (msg.jsonrpc !== '2.0') throw Error('Expected JSON-RPC 2.0.')
      if (msg.id == null && typeof msg.method === 'string') continue
      if (msg.id !== id || msg.error || !msg.result || msg.result.isError)
        throw Error('Invalid or failed MCP response: ' + method)
      return msg.result
    }
  }
  try {
    const protocolVersion = '2025-06-18'
    const init = await request('initialize', {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: 'atlas', version: '1.0.0' },
    })
    if (!init.capabilities?.tools || init.protocolVersion !== protocolVersion)
      throw Error('Incompatible MCP version or capabilities.')
    send({ method: 'notifications/initialized' })
    const { tools } = await request('tools/list', {})
    if (!tools.some((t: { name: string }) => t.name === 'read_research'))
      throw Error('Missing research tool.')
    let cursor = 0,
      revision = '',
      pages = 0
    const sources: unknown[] = []
    for (;;) {
      const result = await request('tools/call', { name: 'read_research', arguments: { cursor } })
      const page = result.structuredContent ?? JSON.parse(result.content[0].text)
      if (
        typeof page.revision !== 'string' ||
        !page.revision ||
        (revision && page.revision !== revision) ||
        !Array.isArray(page.sources) ||
        !page.sources.length
      )
        throw Error('Invalid page or changed revision; refusing partial results.')
      revision = page.revision
      pages++
      sources.push(...page.sources)
      if (sources.length > 200) throw Error('Collection exceeds 200 sources.')
      if (page.next === null) break
      if (page.next !== sources.length) throw Error('Collection is not contiguous.')
      cursor = page.next
    }
    const collection = JSON.stringify({ sources })
    if (Buffer.byteLength(collection) > 12 * 1024 * 1024) throw Error('Collection exceeds 12 MiB.')
    const project = makeProject('mcp', 'Imported research')
    project.docs = parseCollection(collection)
    return { project, revision, pages, collection }
  } finally {
    clearTimeout(timer)
    lines.close()
    child.stdin.end()
    child.kill()
  }
}
export function ask(p: Project, question: string, scope: Scope = cleared()) {
  const run = investigate(p, scope, question)
  return {
    question,
    status: run.status,
    answer: run.answer,
    formula: run.formula,
    steps: run.steps,
    scope: run.scope,
    statements: run.report?.map(({ refs, ...statement }) => ({
      ...statement,
      references: refs.map((r) => run.cited.findIndex((c) => c.doc === r.doc && c.index === r.index) + 1),
    })),
    citations: run.cited.map((r, i) => {
      const d = p.docs.find((d) => d.id === r.doc)!
      const { locator, quote, value, unit, label } = d.entries[r.index]
      return {
        id: i + 1,
        title: d.title,
        known: d.known,
        valid: d.valid,
        url: d.url,
        label,
        value,
        unit,
        locator,
        quote,
      }
    }),
  }
}
