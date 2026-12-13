import type { PDFPageProxy } from 'pdfjs-dist'
import { createWorker, OEM, PSM } from 'tesseract.js'

// Fixed self-hosted files, including in development. Never hand document
// links, languages, worker URLs or model locations to untrusted input.
const asset = (name: string) => new URL('./ocr/' + name, document.baseURI).href
export type Scan = { page: number; confidence: number; image: Blob }
export function scanner(notice: (s: string) => void) {
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined
  const pages: Scan[] = []
  let ended = false
  async function read(page: PDFPageProxy) {
    if (pages.length >= 12) throw Error('Import at most 12 scanned pages at a time.')
    notice('Reading page ' + page.pageNumber + ' on this device…')
    const start = page.getViewport({ scale: 1 })
    const scale = Math.min(3, 2400 / Math.max(start.width, start.height))
    const viewport = page.getViewport({ scale })
    if (!Number.isFinite(scale) || !(viewport.width >= 32 && viewport.height >= 32))
      throw Error('Cannot render this page.')
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    try {
      await page.render({ canvas, viewport, background: 'white' }).promise
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
      let ink = 0
      for (let k = 0; k < data.length && ink < 45; k += 4)
        if (data[k] < 218 || data[k + 1] < 218 || data[k + 2] < 218) ink++
      if (!ink) return ''
      if (!worker) {
        const handle = await createWorker('eng', OEM.LSTM_ONLY, {
          workerPath: asset('worker.min.js'),
          workerBlobURL: false,
          corePath: asset('tesseract-core-lstm.wasm.js'),
          langPath: asset('').replace(/\/$/, ''),
          cacheMethod: 'none',
          gzip: true,
          errorHandler: () => {},
        })
        if (ended) {
          await handle.terminate()
          throw Error('Scan cancelled.')
        }
        worker = handle
        await worker.setParameters({
          preserve_interword_spaces: '1',
          tessedit_pageseg_mode: PSM.AUTO,
          user_defined_dpi: '250',
        })
      }
      const { data: result } = await worker.recognize(canvas)
      if (!result.text.trim())
        throw Error('No readable text on page ' + page.pageNumber + '. Try a clearer scan.')
      // Temporary visual comparison only. It never becomes part of a Source.
      const image = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(Error('Scan preview unavailable.'))),
          'image/jpeg',
          0.91,
        ),
      )
      pages.push({ page: page.pageNumber, confidence: Math.round(result.confidence), image })
      return result.text.replaceAll('\f', '\n')
    } finally {
      canvas.width = canvas.height = 0
    }
  }
  return {
    pages,
    async read(page: PDFPageProxy) {
      let timer: number | undefined
      try {
        return await Promise.race([
          read(page),
          new Promise<never>((_, fail) => {
            timer = window.setTimeout(() => fail(Error('Local OCR timed out. Try fewer pages.')), 45000)
          }),
        ])
      } finally {
        clearTimeout(timer)
      }
    },
    async close() {
      ended = true
      await worker?.terminate()
    },
  }
}
