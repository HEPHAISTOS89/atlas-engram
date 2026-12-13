// Input-only preparation. No processing of the questions or target clauses.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { textLayer } from '../src/engine/pdf.ts'
import { flattenHtml } from '../src/engine/html.ts'
import { expected } from './canada-reference.ts'
const inputs = [
  {
    name: 'TD Bank Group',
    url: 'https://www.td.com/content/dam/tdcom/canada/about-td/pdf/quarterly-results/2025/q2/2025-q2-earnings-newsrelease-en.pdf',
    file: 'td.pdf',
    date: '2025-05-22',
    sha: '496491f7b0c283f7d0806d77a59378f0becd8c929339428ec49f7d3f5dae4779',
  },
  {
    name: 'Teck Resources',
    url: 'https://www.teck.com/news/news-releases/2025/teck-reports-unaudited-third-quarter-results-for-2025',
    file: 'teck.html',
    date: '2025-10-21',
    sha: '758c00b32449b37368ae84159c41025e88f73c45eb092669a704451b5ce39cec',
  },
  {
    name: 'Shopify',
    url: 'https://www.shopify.com/news/shopify-q4-2025-financial-results',
    file: 'shop.html',
    date: '2026-02-11',
    sha: '5e45cb65d4c842f5b100d83fe29e7b10dc79f74b8eb302a9d221a9adff4e0da8',
  },
]
const articles = inputs.concat(
  expected.map(({ name, url, sha, known, entity }) => ({
    name: entity,
    url,
    sha,
    file: '../canada/' + name,
    date: known,
  })),
)
mkdirSync('work/prize', { recursive: true })
const sources = []
for (const a of articles) {
  const bytes = readFileSync('work/prize/' + a.file)
  if (createHash('sha256').update(bytes).digest('hex') !== a.sha) throw Error('Unverified input: ' + a.file)
  const pdf = a.file.endsWith('pdf')
  const text = pdf
    ? await textLayer(
        getDocument({
          data: new Uint8Array(bytes),
          useSystemFonts: true,
          disableFontFace: true,
          verbosity: 0,
        }),
      )
    : flattenHtml(bytes.toString())
  sources.push({
    entity: a.name,
    title: a.name + ' · Results · ' + a.date,
    known: a.date,
    valid: a.date,
    url: a.url,
    format: pdf ? 'PDF' : 'Text',
    text,
  })
}
writeFileSync('work/prize/index.json', JSON.stringify({ sources }))
console.log(
  'public documents',
  sources.length,
  sources.map((s) => s.text.length),
)

if (process.argv.includes('--with-register')) {
  const file = 'work/prize/regulator.pdf'
  const bytes = readFileSync(file)
  if (
    createHash('sha256').update(bytes).digest('hex') !==
    '5989ac335e12ed7bc0d1654d4fb73796fbbe7f69dd59e42396fbee152b183beb'
  )
    throw Error('Regulator file checksum changed')
  sources.push({
    title: 'Domestic stability buffer · June 2024',
    entity: 'OSFI',
    known: '2024-06-18',
    valid: '2024-06-18',
    url: 'https://www.osfi-bsif.gc.ca/en/print/pdf/node/2298',
    format: 'PDF',
    text: await textLayer(
      getDocument({
        data: new Uint8Array(bytes),
        useSystemFonts: true,
        disableFontFace: true,
        verbosity: 0,
      }),
    ),
  })
  writeFileSync('work/prize/registered.json', JSON.stringify({ sources }))
}
