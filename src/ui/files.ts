import { textLayer } from '../engine/pdf.ts'
import { inferFormat, limits, parseText } from '../engine/ingest.ts'
export async function readFile(file: File) {
  if (file.size > limits.bytes) throw Error('Choose a file up to 12 MiB.')
  if (/\.html?$/i.test(file.name)) {
    const { flattenHtml } = await import('../engine/html.ts')
    const text = flattenHtml(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    return {
      ...parseText(text, 'Text', file.name),
      hintNote: 'Flattened HTML; locators refer to the extracted lines.',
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
  return parseText(await textLayer(loading), format, file.name)
}
