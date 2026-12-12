import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [
    react(),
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
