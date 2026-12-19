import { cp, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json')))
const { version } = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
const target = fileURLToPath(new URL('../public/pdfjs/' + version + '/', import.meta.url))
await mkdir(target, { recursive: true })
for (const entry of ['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE']) {
  await cp(join(source, entry), join(target, entry), { recursive: true })
}
