import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { outputPdf } from './documents'
import { pageIndices } from './pages'
import type { Progress, Settings } from '../types'

import { layout } from './pageLayout'

export async function addMarks(id: string, doc: PDFDocument, opts: Settings, progress: Progress) {
  const watermark = id === 'watermark'
  const selected = watermark ? pageIndices(opts.pages, doc.getPageCount()) : doc.getPageIndices()
  const font = await doc.embedFont(watermark ? StandardFonts.HelveticaBold : StandardFonts.Helvetica)
  const label = opts.text?.trim()
  if (watermark) {
    if (!label || label.length > 80 || /[\x00-\x1f]/.test(label)) throw new Error('Enter 1–80 printable watermark characters.')
    try { font.encodeText(label) } catch { throw new Error('Use text supported by Helvetica for this watermark.') }
  }
  for (const [index, i] of selected.entries()) {
    const page = doc.getPage(i)
    const view = layout(page)
    const text = watermark ? label : String(Number(opts.start) + i)
    const size = Math.min(watermark ? 64 : 12, view.height * (watermark ? .14 : .08), view.width * .85 / font.widthOfTextAtSize(text, 1))
    const width = font.widthOfTextAtSize(text, size)
    let u = (view.width - width) / 2
    if (!watermark && opts.position === 'Left') u = view.width * .05
    if (!watermark && opts.position === 'Right') u = view.width * .95 - width
    const v = watermark ? (view.height - size * .72) / 2 : Math.min(18, view.height * .05)
    page.drawText(text, { ...view.point(u, v), size, font, color: rgb(.19, .17, .26),
      opacity: watermark ? Number(opts.opacity) : 1, rotate: degrees(view.angle) })
    progress((index + 1) / (selected.length + 1), 'Marking page ' + (i + 1))
  }
  return { files: [await outputPdf(doc, id + '.pdf', doc.getPageCount())] }
}
