import { textLayer } from '../engine/pdf.ts'
import { inferFormat, limits, parseText } from '../engine/ingest.ts'
import type { Material } from '../engine/ingest.ts'
import type { Scan } from './scan.ts'
export type InputMaterial = Material & { scans?: Scan[] }
export async function readFile(file: File, notice: (s: string) => void = () => {}): Promise<InputMaterial> {
  if (file.size > limits.bytes) throw Error('Choose a file up to 12 MiB.')
  if (/\.html?$/i.test(file.name)) {
    const { flattenHtml } = await import('../engine/html.ts')
    const text = flattenHtml(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    return {
      ...parseText(text, 'Text', file.name),
      hintNote:
        'HTML text only. Uses the main section when present and omits navigation. Dates apply to the whole extract.',
    }
  }
  const format = inferFormat(file.name)
  if (format !== 'PDF')
    return parseText(
      new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
      format,
      file.name,
    )
  const [pdf, { default: worker }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker
  const loading = pdf.getDocument({
    data: await file.arrayBuffer(),
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
  })
  let reader: ReturnType<typeof import('./scan.ts').scanner> | undefined
  try {
    const layer = await textLayer(loading, async (page) => {
      reader ??= (await import('./scan.ts')).scanner(notice)
      return reader.read(page)
    })
    return { ...parseText(layer, format, file.name), scans: reader?.pages }
  } finally {
    await reader?.close()
  }
}
