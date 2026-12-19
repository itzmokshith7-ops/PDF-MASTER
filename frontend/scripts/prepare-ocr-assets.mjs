import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const target = fileURLToPath(new URL('../public/ocr-engine/', import.meta.url))
await mkdir(target, { recursive: true })
async function copyAssets(pkg, names) {
  const root = dirname(fileURLToPath(import.meta.resolve(pkg + '/package.json')))
  for (const path of names) await copyFile(join(root, path), join(target, path.split('/').pop()))
}
await copyAssets('tesseract.js', ['dist/tesseract.min.js', 'dist/worker.min.js',
  'dist/tesseract.min.js.LICENSE.txt', 'dist/worker.min.js.LICENSE.txt'])
await copyAssets('tesseract.js-core', ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'])
await copyAssets('@tesseract.js-data/eng', ['4.0.0_best_int/eng.traineddata.gz'])
await copyFile(new URL('./ocr-worker.js', import.meta.url), join(target, 'ocr-worker.js'))
