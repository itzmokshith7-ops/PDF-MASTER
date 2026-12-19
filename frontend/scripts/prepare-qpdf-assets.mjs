import { copyFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkg = dirname(fileURLToPath(import.meta.resolve('@neslinesli93/qpdf-wasm')))
const target = fileURLToPath(new URL('../public/qpdf-engine/', import.meta.url))
await mkdir(target, { recursive: true })
for (const name of ['qpdf.js', 'qpdf.wasm']) await copyFile(join(pkg, name), join(target, name))
await copyFile(new URL('./security-worker.js', import.meta.url), join(target, 'security-worker.js'))
