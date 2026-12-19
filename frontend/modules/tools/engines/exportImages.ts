import { loadLocalPdf } from '../../preview/pdfEngine'
import { pageIndices } from './pages'
import type { Progress, Settings, Source, Tool } from '../types'

export async function exportImages(tool: Tool, source: Source, opts: Settings, signal: AbortSignal, progress: Progress) {
  const selected = pageIndices(opts.pages, source.pages)
  if (selected.length > tool.limits.maxOutputs) throw new Error('Export up to 100 pages per run.')
  const data = new Uint8Array(await source.file.arrayBuffer())
  signal.throwIfAborted()
  const task = loadLocalPdf(data)
  let destroying: Promise<void> | undefined
  const dispose = () => { destroying ??= task.destroy().catch(() => {}); return destroying }
  signal.addEventListener('abort', dispose, { once: true })
  try {
    const pdf = await task.promise
    const files: File[] = []
    let total = 0
    for (const i of selected) {
      signal.throwIfAborted()
      const page = await pdf.getPage(i + 1)
      const viewport = page.getViewport({ scale: Number(opts.dpi) / 72 })
      const w = Math.ceil(viewport.width), h = Math.ceil(viewport.height)
      if (!Number.isFinite(w * h) || w < 1 || h < 1 || w * h > 12_000_000 || Math.max(w,h) > 8192)
        throw new Error('This page exceeds the image dimensions at this resolution. Choose a lower DPI.')
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      try {
        const mime = opts.format === 'JPEG' ? 'image/jpeg' : 'image/png'
        await page.render({ canvas, viewport, background: '#ffffff' }).promise
        signal.throwIfAborted()
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          value => value ? resolve(value) : reject(new Error('Image encoding failed.')), mime, .9))
        total += blob.size
        if (total > 64 * 1024 * 1024 || blob.size > 30 * 1024 * 1024)
          throw new Error('Image output is too large. Select fewer pages or a lower DPI.')
        const checked = await createImageBitmap(blob)
        const valid = checked.width === w && checked.height === h && blob.type === mime
        checked.close()
        if (!valid) throw new Error('Image validation failed.')
        files.push(new File([blob], 'page-' + String(i + 1).padStart(3, '0') + (opts.format === 'JPEG' ? '.jpg' : '.png'), { type: mime }))
      } finally { canvas.width = canvas.height = 0; page.cleanup() }
      progress(files.length / selected.length, 'Exported page ' + (i + 1))
    }
    return { files }
  } finally {
    signal.removeEventListener('abort', dispose)
    await dispose()
  }
}
