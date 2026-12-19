import type { PDFDocumentProxy } from 'pdfjs-dist'

export interface RunBox {
  start: number; end: number
  // Four PDF.js viewport points in percentage coordinates, in reading order.
  points: number[][]
}
export interface SourcePage { page: number; text: string; boxes: RunBox[] }
export interface Citation { page: number; start: number; quote: string }
export interface Answer { text: string; front?: string; choices?: string[]; correct?: number; citation: Citation }
export interface AiResult { file: File; pages: SourcePage[]; items: Answer[]; mode: string }

export async function readPages(pdf: PDFDocumentProxy, selected: number[], signal: AbortSignal) {
  const pages: SourcePage[] = []
  let length = 0
  for (const index of selected) {
    signal.throwIfAborted()
    const page = await pdf.getPage(index + 1)
    const view = page.getViewport({scale: 1})
    const reader = page.streamTextContent().getReader()
    const current: SourcePage = { page: index + 1, text: '', boxes: [] }
    try {
      for (;;) {
        const {value, done} = await reader.read()
        signal.throwIfAborted()
        if (done) break
        for (const item of value.items) {
          if (!('str' in item)) continue
          const text = item.str.replace(/\s+/gu, ' ').trim()
          if (!text) continue
          const gap = current.text ? ' ' : ''
          length += gap.length + text.length
          if (length > 16000) throw new Error('Choose fewer pages. This AI run supports 16,000 text characters.')
          const start = current.text.length + gap.length
          current.text += gap + text
          const [a,b,c,d,x,y] = item.transform
          const scale = Math.hypot(a,b) || 1
          const style = value.styles[item.fontName]
          const ascent = style?.ascent ?? .85, descent = style?.descent ?? -.2
          function point(t: number, h: number) {
            const [vx,vy] = view.convertToViewportPoint(x + t * item.width * a / scale + c*h,
              y + t * item.width * b / scale + d*h)
            return [vx / view.width * 100, vy / view.height * 100]
          }
          const dir = item.dir === 'rtl'
          current.boxes.push({start,end:start + text.length,
            points:[point(dir ? 1 : 0,ascent),point(dir ? 0 : 1,ascent),point(dir ? 0 : 1,descent),point(dir ? 1 : 0,descent)]})
        }
      }
    } finally { reader.releaseLock(); page.cleanup() }
    if (!current.text) throw new Error('Page ' + (index + 1) + ' has no embedded text. Use Create a searchable PDF in OCR, or select a page with text.')
    pages.push(current)
  }
  return pages
}
