import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkg = dirname(fileURLToPath(import.meta.resolve('@matbee/libreoffice-converter/package.json')))
const target = fileURLToPath(new URL('../public/office-engine/', import.meta.url))
await mkdir(target, { recursive: true })
for (const file of ['soffice.js', 'soffice.wasm', 'soffice.data', 'soffice.worker.js']) {
  await copyFile(join(pkg, 'wasm', file), join(target, file))
}
await copyFile(join(pkg, 'dist', 'browser.worker.global.js'), join(target, 'browser.worker.global.js'))
await copyFile(new URL('./office-worker.js', import.meta.url), join(target, 'office-worker.js'))
