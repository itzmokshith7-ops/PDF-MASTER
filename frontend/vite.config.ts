import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

// Restrict network access from the Office worker and its pthread workers.
const restrictOfficeWorker: Connect.NextHandleFunction = (_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self' blob:; connect-src 'self'")
  next()
}
// OCR workers load their runtime and English model from this installation.
const restrictOcrWorker: Connect.NextHandleFunction = (_req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' data:")
  next()
}
const proxy = { '/api/v1': 'http://127.0.0.1:8000' }

export default defineConfig({
  build: { license: { fileName: 'third-party-licenses.md' } },
  optimizeDeps: { include: ['pdfjs-dist', 'react-dropzone', 'pdf-lib', 'fflate'] },
  plugins: [react(), tailwindcss(), {
    name: 'office-worker-policy',
    configureServer(server) {
      server.middlewares.use('/office-engine/', restrictOfficeWorker)
      server.middlewares.use('/ocr-engine/', restrictOcrWorker)
    },
    configurePreviewServer(server) {
      server.middlewares.use('/office-engine/', restrictOfficeWorker)
      server.middlewares.use('/ocr-engine/', restrictOcrWorker)
    },
  }],
  server: { host: '127.0.0.1', port: 5173, strictPort: true, headers, proxy },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true, headers, proxy },
})
