import { loadLocalPdf } from '../../preview/pdfEngine'
import { pageIndices } from './pages'
import { wordTextFile } from './wordText'
import type { Progress, Settings, Source, Tool } from '../types'

export async function exportText(tool: Tool, source: Source, opts: Settings, signal: AbortSignal, progress: Progress) {
  const selected = pageIndices(opts.pages, source.pages)
  const data = new Uint8Array(await source.file.arrayBuffer())
  signal.throwIfAborted()
  const task = loadLocalPdf(data)
  let stopped: Promise<void> | undefined
  const stop = () => { stopped ??= task.destroy().catch(() => {}); return stopped }
  signal.addEventListener('abort', stop, { once: true })
  try {
    const pdf = await task.promise
    const pages: string[] = []
    let characters = 0
    let lines = 0
    for (const index of selected) {
      signal.throwIfAborted()
      const page = await pdf.getPage(index + 1)
      const reader = page.streamTextContent().getReader()
      const chunks: string[] = []
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          signal.throwIfAborted()
          for (const item of value.items) {
            if (!('str' in item)) continue
            characters += item.str.length + 1
            if (item.hasEOL) lines++
            if (characters > 2_000_000 || lines > 40_000)
              throw new Error('This text export is too large. Choose fewer pages.')
            chunks.push(item.str + (item.hasEOL ? '\n' : ''))
          }
        }
      } finally { reader.releaseLock(); page.cleanup() }
      pages.push(chunks.join('').trim())
      progress(pages.length / selected.length, 'Read page ' + (index + 1))
    }
    if (!pages.some(Boolean)) throw new Error('These pages have no embedded text. Image-only scans need OCR.')
    const text = pages.join('\n\f\n')
    const file = tool.id === 'pdf-to-word' ? wordTextFile(pages) :
      new File([text], 'extracted-text.txt', { type: 'text/plain;charset=utf-8' })
    const empty = pages.filter(p => !p).length
    const preview = text.slice(0, 5000).replaceAll('\f','\n────────\n')
    return { files: [file], previewText: preview + (text.length > 5000 ? '\n…' : ''),
      note: empty ? `${empty} selected page(s) had no embedded text. Their page breaks are preserved.` : undefined }
  } finally {
    signal.removeEventListener('abort', stop)
    await stop()
  }
}
