// Standalone, read-only JSON-RPC fixture. Does not import ATLAS code.
import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
const mode = process.argv[2]
const resource = mode.endsWith('.json')
const uri = 'research://briefing/edition'
const item = resource
  ? { name: 'Research', uri, mimeType: 'application/json' }
  : { name: 'read_research', inputSchema: { type: 'object' } }
const type = resource ? 'resources' : 'tools'
let ready = false
for await (const line of createInterface({ input: process.stdin })) {
  const { method, id, params } = JSON.parse(line)
  const reply = (result) => console.log(JSON.stringify({ id, jsonrpc: '2.0', result }))
  if (method === 'initialize') {
    reply({
      protocolVersion: '2025-06-18',
      capabilities: { [type]: {} },
      serverInfo: { name: 'two-pages', version: '1.0.0' },
    })
  } else if (method === 'notifications/initialized') {
    ready = true
  } else if (!ready) process.exit(2)
  else if (method === type + '/list') {
    const key = params?.cursor
    if (!key) reply({ [type]: mode === 'dupe' ? [item] : [], nextCursor: 'opaque:2' })
    else if (key === 'opaque:2') reply({ [type]: [item], nextCursor: mode === 'loop' ? key : undefined })
    else process.exit(3)
  } else if (method === 'resources/read' && resource && params.uri === uri) {
    reply({ contents: [{ uri, mimeType: 'application/json', text: readFileSync(mode, 'utf8') }] })
  } else if (method === 'tools/call' && !resource && params.name === 'read_research') {
    const i = params.arguments.cursor
    const sources = [
      { title: 'Record ' + i, text: 'Field ' + i + ': 100 USD', known: '2024-05-31', valid: '2024-05-31' },
    ]
    const structuredContent = {
      revision: mode === 'drift' && i ? 'new' : 'one',
      sources,
      next: i === 0 ? 1 : null,
    }
    reply({ content: [{ type: 'text', text: JSON.stringify(structuredContent) }], structuredContent })
  } else process.exit(4)
}
