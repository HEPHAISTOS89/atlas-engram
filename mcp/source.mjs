// A deliberately small, read-only MCP stdio server. The host, not the caller,
// selects one file at startup. No argument to a tool is interpreted as a path.
import { readFileSync, statSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createHash } from 'node:crypto'
const path = process.argv[2]

let revision, sources, shelf
if (process.argv[3] === '--indexed') {
  const { openShelf } = await import('../engram/shelf.ts')
  shelf = openShelf(path, process.argv[4])
} else {
  if (!path || !statSync(path).isFile() || statSync(path).size > 12 * 1024 * 1024)
    throw Error('Expected one collection file up to 12 MiB')
  const bytes = readFileSync(path)
  revision = createHash('sha256').update(bytes).digest('hex')
  sources = JSON.parse(bytes.toString('utf8')).sources
  if (!Array.isArray(sources) || !sources.length || sources.length > 200)
    throw Error('Expected 1–200 sources')
}
const select = {
  name: 'select_archive',
  description: 'Pin a single dated, exact-term intersection before paging. Refuses over 200 matches.',
  inputSchema: {
    type: 'object',
    required: ['query', 'asOf'],
    properties: { query: { type: 'string', maxLength: 500 }, asOf: { type: 'string', format: 'date' } },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: false },
}
const name = 'read_research'
const tool = {
  name,
  description: 'Read the next batch in an immutable ATLAS research collection. Omit cursor to start.',
  inputSchema: {
    type: 'object',
    properties: { cursor: { type: 'integer', minimum: 0 } },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
}
let phase = 0
for await (const l of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let q
  try {
    q = JSON.parse(l)
  } catch {
    console.log(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }),
    )
    continue
  }
  const respond = (payload) =>
    console.log(JSON.stringify({ jsonrpc: '2.0', id: q?.id ?? null, ...payload }))
  const ok = (result) => respond({ result })
  const error = (code, message) => respond({ error: { code, message } })
  if (q?.jsonrpc !== '2.0' || typeof q.method !== 'string') {
    error(-32600, 'Invalid request')
    continue
  }
  if (q.id == null) {
    if (q.method === 'notifications/initialized' && phase === 1) phase = 2
    continue
  }
  if (q.method === 'ping') {
    ok({})
    continue
  }
  if (q.method === 'initialize') {
    phase = 1
    ok({
      protocolVersion: '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'atlas-local-research', version: '1.0.0' },
    })
    continue
  }
  if (phase !== 2) {
    error(-32002, 'Not initialized')
    continue
  }
  if (q.method === 'tools/list') {
    ok({ tools: shelf ? [select, tool] : [tool] })
    continue
  }
  if (q.method !== 'tools/call') {
    error(-32601, 'Method not found')
    continue
  }
  const args = q.params?.arguments ?? {},
    cursor = args.cursor ?? 0
  if (shelf && q.params?.name === select.name) {
    if (
      sources ||
      !args ||
      typeof args !== 'object' ||
      Array.isArray(args) ||
      Object.keys(args).some((k) => !['query', 'asOf'].includes(k))
    ) {
      error(-32602, 'Expected one archive selection per session')
      continue
    }
    try {
      const pin = shelf.find(args.query, args.asOf)
      revision = pin.revision
      sources = pin.sources
      ok({ content: [{ type: 'text', text: JSON.stringify({ revision, count: sources.length }) }] })
    } catch {
      error(-32602, 'Cannot select archive. Check scope or narrow the terms.')
    }
    continue
  }
  if (
    !sources ||
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    q.params?.name !== name ||
    Object.keys(args).some((k) => k !== 'cursor') ||
    !Number.isSafeInteger(cursor) ||
    cursor < 0 ||
    cursor >= sources.length
  ) {
    error(-32602, 'Expected read_research with a valid cursor')
    continue
  }
  const end = Math.min(cursor + 3, sources.length)
  const page = { revision, sources: sources.slice(cursor, end), next: end === sources.length ? null : end }
  ok({ content: [{ type: 'text', text: JSON.stringify(page) }] })
}

shelf?.close()
