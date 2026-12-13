// Pull from a trusted stdio server. No shell, network fallback, URL fetches,
// recursive tool use, or executable instructions read from the corpus.
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { makeProject, cleared } from '../src/engine/model.ts'
import type { Project, Scope } from '../src/engine/model.ts'
import { investigate } from '../src/engine/investigate.ts'
import { parseCollection } from '../src/engine/collection.ts'
const server = fileURLToPath(new URL('source.mjs', import.meta.url))
export type ResourcePin = { uri: string; sha256: string }
// A resource may only be selected by the trusted caller. Never follow
// a resource link from a document or invoke an arbitrary advertised tool.
export async function readResearch(
  path: string,
  program = server,
  resource?: ResourcePin,
  indexed?: { keyFile: string; query: string; asOf: string },
) {
  if (indexed && (resource || program !== server))
    throw Error('Indexed archives require the fixed bundled server.')
  if (resource && (!resource.uri || resource.uri.length > 2048 || !/^[a-f0-9]{64}$/.test(resource.sha256)))
    throw Error('Resource URI and SHA-256 required.')
  const child = spawn(
    process.execPath,
    [program, path, ...(indexed ? ['--indexed', indexed.keyFile] : [])],
    {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { PATH: process.env.PATH },
    },
  )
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
  async function discover(kind: 'tools' | 'resources', wanted: string) {
    let cursor: string | undefined,
      matches = 0
    const seen = new Set<string>()
    for (let pages = 0; pages < 16; pages++) {
      const result = await request(kind + '/list', cursor === undefined ? {} : { cursor })
      const items = result[kind]
      if (!Array.isArray(items) || items.length > 1000) throw Error('Invalid MCP listing.')
      for (const item of items) {
        if ((kind === 'tools' ? item?.name : item?.uri) === wanted) matches++
      }
      cursor = result.nextCursor
      if (cursor === undefined) {
        if (matches !== 1) throw Error('Missing or ambiguous MCP entry.')
        return
      }
      if (typeof cursor !== 'string' || !cursor || cursor.length > 4096 || seen.has(cursor))
        throw Error('Invalid or repeated MCP cursor.')
      seen.add(cursor)
    }
    throw Error('MCP listing exceeds 16 pages.')
  }
  try {
    const protocolVersion = '2025-06-18'
    const init = await request('initialize', {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: 'atlas', version: '1.0.0' },
    })
    if (!init.capabilities?.[resource ? 'resources' : 'tools'] || init.protocolVersion !== protocolVersion)
      throw Error('Incompatible MCP version or capabilities.')
    send({ method: 'notifications/initialized' })
    if (resource) {
      await discover('resources', resource.uri)
      const { contents } = await request('resources/read', { uri: resource.uri })
      if (
        !Array.isArray(contents) ||
        contents.length !== 1 ||
        contents[0]?.uri !== resource.uri ||
        typeof contents[0].text !== 'string' ||
        contents[0].blob !== undefined ||
        (contents[0].mimeType !== undefined && contents[0].mimeType !== 'application/json')
      )
        throw Error('Invalid MCP resource.')
      const collection: string = contents[0].text
      if (Buffer.byteLength(collection) > 12 * 1024 * 1024) throw Error('Collection exceeds 12 MiB.')
      const revision = createHash('sha256').update(collection).digest('hex')
      if (revision !== resource.sha256) throw Error('Resource digest mismatch.')
      const project = makeProject('mcp', 'Imported research')
      project.docs = parseCollection(collection)
      return { project, revision, pages: 1, collection }
    }
    await discover('tools', 'read_research')
    let cursor = 0,
      revision = '',
      pages = 0
    let expected: number | undefined
    if (indexed) {
      await discover('tools', 'select_archive')
      const selected = await request('tools/call', {
        name: 'select_archive',
        arguments: { query: indexed.query, asOf: indexed.asOf },
      })
      const pin = JSON.parse(selected.content[0].text)
      if (
        !Number.isInteger(pin.count) ||
        pin.count < 0 ||
        pin.count > 200 ||
        !/^[a-f0-9]{64}$/.test(pin.revision)
      )
        throw Error('Invalid archive selection.')
      if (!pin.count) throw Error('No matching records in the selected time window.')
      revision = pin.revision
      expected = pin.count
    }
    const sources: unknown[] = []
    for (;;) {
      const result = await request('tools/call', { name: 'read_research', arguments: { cursor } })
      const page = result.structuredContent ?? JSON.parse(result.content[0].text)
      if (
        typeof page.revision !== 'string' ||
        !page.revision ||
        (revision && page.revision !== revision) ||
        !Array.isArray(page.sources) ||
        !page.sources.length ||
        page.sources.length + sources.length > 200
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
    if (
      indexed &&
      (expected !== sources.length ||
        createHash('sha256').update(collection).digest('hex') !== revision ||
        project.docs.some(
          (d) => d.known > indexed.asOf || d.valid > indexed.asOf || (d.until && d.until <= indexed.asOf),
        ))
    )
      throw Error('Archive result does not match the pinned scope.')
    return { project, revision, pages, collection }
  } finally {
    clearTimeout(timer)
    lines.close()
    child.stdin.end()
    child.kill()
  }
}
export function readShelf(path: string, keyFile: string, query: string, asOf: string) {
  return readResearch(path, server, undefined, { keyFile, query, asOf })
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
