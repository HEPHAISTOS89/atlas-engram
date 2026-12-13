import { limits } from './ingest.ts'
import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist'

export async function textLayer(
  loading: PDFDocumentLoadingTask,
  scan?: (page: PDFPageProxy) => Promise<string>,
) {
  const pages: string[] = []
  let size = 0
  try {
    const book = await loading.promise
    if (book.numPages > limits.pages)
      throw Error('PDF exceeds ' + limits.pages + ' pages. Import an excerpt.')
    for (let i = 1; i <= book.numPages; i++) {
      const page = await book.getPage(i),
        content = await page.getTextContent()
      let body = ''
      for (const item of content.items) {
        if ('str' in item) {
          body += item.str + (item.hasEOL ? '\n' : '')
          if (body.length + size > limits.characters)
            throw Error('PDF has too much text. Import an excerpt.')
        }
      }
      if (!body.trim() && scan) body = await scan(page)
      if (body.length + size > limits.characters) throw Error('PDF has too much text. Import an excerpt.')
      size += body.length
      pages.push(body.replaceAll('\f', '\n'))
      page.cleanup()
    }
  } finally {
    await loading.destroy()
  }
  if (!pages.join('').trim()) throw Error('No text layer was found. Run OCR before importing this PDF.')
  return pages.join('\f')
}
