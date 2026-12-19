import { degrees } from 'pdf-lib'
import type { PDFPageProxy } from 'pdfjs-dist'
import { loadLocalPdf } from '../preview/pdfEngine'
import { readPdf, outputPdf } from '../tools/engines/documents'
import { pageIndices } from '../tools/engines/pages'
import type { Progress, Settings, Source, Tool } from '../tools/types'
import { ocrSession } from './session'

const pixelBudget = 6_000_000
function textResult(pages: string[], note?: string) {
  const text = pages.join('\n\f\n')
  if (!pages.some(page => page.trim())) throw new Error('No printed English text was recognized. Try a sharper, upright scan.')
  return { files: [new File([text], 'recognized-text.txt', { type: 'text/plain;charset=utf-8' })],
    previewText: text.slice(0, 5000).replaceAll('\f', '\n────────\n'), note }
}
function fitScale(width: number, height: number, preferred: number) {
  if (!Number.isFinite(width * height) || width <= 0 || height <= 0) throw new Error('Invalid page dimensions.')
  return Math.min(preferred, Math.sqrt(pixelBudget / (width * height)), 8192 / Math.max(width, height))
}
async function imageForOcr(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = fitScale(bitmap.width, bitmap.height, 1)
  const canvas = new OffscreenCanvas(Math.max(1, Math.floor(bitmap.width * scale)), Math.max(1, Math.floor(bitmap.height * scale)))
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot render images.')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    bitmap.close()
    canvas.width = canvas.height = 0
  }
}
async function renderScan(page: PDFPageProxy) {
  const view = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: fitScale(view.width, view.height, 200 / 72) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(viewport.width))
  canvas.height = Math.max(1, Math.ceil(viewport.height))
  try {
    await page.render({ canvas, viewport, background: '#ffffff' }).promise
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Page rendering failed.')), 'image/png'))
  } finally { canvas.width = canvas.height = 0 }
}

export async function runOcr(tool: Tool, source: Source, settings: Settings, signal: AbortSignal, progress: Progress) {
  const session = ocrSession(signal)
  try {
    if (tool.inputs.kind === 'images') {
      const { text } = await session.recognize(await imageForOcr(source.file), false, progress)
      return textResult([text.trim()])
    }
    const selected = pageIndices(settings.pages, source.pages)
    const limit = tool.limits.maxSelectedPages!
    if (selected.length > limit) throw new Error('Select up to ' + limit + ' pages per OCR job.')
    const searchable = tool.id === 'searchable-pdf'
    const doc = searchable ? await readPdf(source.file) : undefined
    const data = new Uint8Array(await source.file.arrayBuffer())
    signal.throwIfAborted()
    const task = loadLocalPdf(data)
    let destroying: Promise<void> | undefined
    const dispose = () => destroying ??= task.destroy().catch(() => {})
    signal.addEventListener('abort', dispose, { once: true })
    try {
      const pdf = await task.promise
      const texts: string[] = []
      let existing = 0, added = 0, empty = 0
      for (const [n, index] of selected.entries()) {
        signal.throwIfAborted()
        const report: Progress = (fraction, message) => progress((n + fraction) / selected.length, 'Page ' + (index + 1) + ' · ' + message)
        report(0, 'Reading page')
        const page = await pdf.getPage(index + 1)
        try {
          if (doc && (await page.getTextContent()).items.some(item => 'str' in item && item.str.trim())) {
            existing++
            continue
          }
          const result = await session.recognize(await renderScan(page), searchable, report)
          signal.throwIfAborted()
          const text = result.text.trim()
          texts.push(text)
          if (!text) { empty++; continue }
          if (doc) {
            if (!result.pdf?.length) throw new Error('The OCR engine returned an empty text layer.')
            const [layer] = await doc.embedPdf(result.pdf, [0])
            // Map the upright OCR raster back through the visible crop, rotation and PDF user unit.
            const view = page.getViewport({ scale: 1 })
            const [x, y] = view.convertToPdfPoint(0, view.height)
            doc.getPage(index).drawPage(layer, { x, y, width: view.width / page.userUnit,
              height: view.height / page.userUnit, rotate: degrees(view.rotation) })
            added++
          }
        } finally { page.cleanup() }
      }
      signal.throwIfAborted()
      if (!doc) return textResult(texts, empty ? empty + ' selected page(s) returned no text.' : undefined)
      if (!added && !existing) throw new Error('No text was recognized on the selected pages. Try a clearer scan.')
      const note = 'Added OCR to ' + added + ' page(s). Already had text: ' + existing + '. No text recognized: ' + empty + '.'
      const file = added ? await outputPdf(doc, 'searchable.pdf', source.pages) :
        new File([source.file], 'searchable.pdf', { type: 'application/pdf' })
      return { files: [file], note }
    } finally { signal.removeEventListener('abort', dispose); await dispose() }
  } finally { session.close() }
}
