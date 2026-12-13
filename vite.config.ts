import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const opticalAssets = new Map([
  ['worker.min.js', 'tesseract.js/dist/worker.min.js'],
  ['tesseract-core-lstm.wasm.js', 'tesseract.js-core/tesseract-core-lstm.wasm.js'],
  ['eng.traineddata.gz', '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'],
])
function localOCR(): Plugin {
  const files = new Map(
    [...opticalAssets].map(([name, path]) => {
      const data = readFileSync('node_modules/' + path)
      const expected = JSON.parse(readFileSync('bench/ocr.json', 'utf-8'))[name]
      if (createHash('sha256').update(data).digest('hex') !== expected)
        throw Error('Unexpected OCR file: ' + name)
      return ['ocr/' + name, data] as const
    }),
  )
  return {
    name: 'local-ocr',
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source })
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.slice(1) || ''
        const data = files.get(path)
        if (!data) return next()
        res.setHeader(
          'Content-Type',
          path.endsWith('.js') ? 'application/javascript' : 'application/octet-stream',
        )
        res.end(data)
      })
    },
  }
}
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [
    react(),
    localOCR(),
    {
      name: 'local-only',
      apply: 'build',
      // Model downloads, workers and fonts are self-hosted. Imported documents
      // never become HTML. This policy also closes accidental remote fetches.
      transformIndexHtml() {
        const content = [
          "default-src 'self'",
          "base-uri 'none'",
          "form-action 'none'",
          "object-src 'none'",
          "frame-src 'none'",
          "connect-src 'self'",
          "worker-src 'self' blob:",
          "img-src 'self' data: blob:",
          "script-src 'self' 'wasm-unsafe-eval'",
          "style-src 'self' 'unsafe-inline'",
        ].join('; ')
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content },
            injectTo: 'head-prepend',
          },
        ]
      },
    },
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', strictPort: true },
  preview: { host: '127.0.0.1', strictPort: true },
})
