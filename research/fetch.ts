// Acquire only named, public, non-executable inputs. Empty work/ is OK.
// Preserve local files. Never silently call a changed issuer page the same test.
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { inputs } from './reports.ts'
import { filings } from './filings.ts'
import { targets } from './transfer.ts'
import { later } from './new-sector.ts'
import { basis } from './basis.ts'
import { frozen } from './frozen.ts'
import { release } from './release.ts'
import { travel } from './travel.ts'

type ManifestItem = { file: string; url: string; sha256?: string; hash?: string }
const data = (name: string, field: string) =>
  JSON.parse(readFileSync('docs/measurements/' + name + '.json', 'utf8'))[field] as ManifestItem[]
const plans = [
  { folder: 'field', items: inputs, expected: data('reports', 'manifest') },
  { folder: 'transfer', items: filings, expected: data('filings', 'checked') },
  {
    folder: 'blind',
    items: [...targets, ...later, basis[0], ...frozen, ...release, travel],
    expected: ['transfer', 'new-sector', 'basis', 'frozen', 'release', 'travel'].flatMap((id) =>
      data(id, 'cases'),
    ),
  },
]
for (const { folder, items, expected } of plans) {
  const dir = join('work', folder)
  mkdirSync(dir, { recursive: true })
  for (const { file, url } of items) {
    try {
      const path = join(dir, file)
      const entry = expected.find((x) => x.file === file && x.url === url)
      if (!entry || !url.startsWith('https://')) throw Error('No reference manifest.')
      const known = existsSync(path)
      let bytes: Buffer
      if (!known) {
        if (process.argv.includes('--offline')) throw Error('Not present. Run without --offline to fetch.')
        await wait(1000)
        const res = await fetch(url, {
          signal: AbortSignal.timeout(90000),
          headers: {
            'user-agent':
              'ATLAS-ENGRAM public filing analysis (https://github.com/HEPHAISTOS89/atlas-engram)',
          },
        })
        if (!res.ok || !res.body || !res.url.startsWith('https://'))
          throw Error('Cannot download: ' + res.status)
        const chunks: Uint8Array[] = []
        let size = 0
        for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
          size += chunk.byteLength
          if (size > 12 * 1024 * 1024) throw Error('Too large')
          chunks.push(chunk)
        }
        bytes = Buffer.concat(chunks)
      } else bytes = readFileSync(path)
      const hash = createHash('sha256').update(bytes).digest('hex')
      if (hash !== (entry.sha256 || entry.hash)) {
        if (!known && !existsSync(path + '.changed'))
          writeFileSync(path + '.changed', bytes, { flag: 'wx', mode: 0o600 })
        throw Error('SHA-256 changed: ' + hash + '. Inspect separately; do not count as a reproduction.')
      }
      if (!known) writeFileSync(path, bytes, { flag: 'wx', mode: 0o600 })
      console.log('Verified', file)
    } catch (e) {
      console.error(file, url, e instanceof Error ? e.message : 'Unavailable')
      process.exitCode = 1
    }
  }
}
