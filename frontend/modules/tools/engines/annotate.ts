import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import { markHeight, markWidth, readMarks } from '../annotationModel'
import { outputPdf } from './documents'
import { layout } from './pageLayout'
import type { Progress } from '../types'

export async function annotate(doc: PDFDocument, value: string, progress: Progress) {
  const marks = readMarks(value, doc.getPageCount())
  if (!marks.length) throw new Error('Add at least one mark before processing.')
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const [i, mark] of marks.entries()) {
    const page = doc.getPage(mark.page - 1)
    const crop = page.getCropBox(), media = page.getMediaBox()
    const x = Math.max(crop.x, media.x), y = Math.max(crop.y, media.y)
    const width = Math.min(crop.x + crop.width, media.x + media.width) - x
    const height = Math.min(crop.y + crop.height, media.y + media.height) - y
    if (width <= 0 || height <= 0) throw new Error('This page has an unsupported crop box.')
    const view = layout(page, { x, y, width, height })
    const w = view.width * markWidth / 100, h = view.height * markHeight / 100
    const u = view.width * mark.left / 100, v = view.height * (100 - mark.top - markHeight) / 100
    const rotate = degrees(view.angle)
    if (mark.kind === 'Highlight') {
      page.drawRectangle({ ...view.point(u, v), width: w, height: h, rotate, color: rgb(1,.79,.08), opacity: .42 })
    } else {
      const text = mark.text.trim()
      try { font.encodeText(text) } catch { throw new Error('Use Western European characters in text labels.') }
      const size = Math.min(h * .72, w / font.widthOfTextAtSize(text, 1))
      page.drawText(text, { ...view.point(u, v + (h - size * .72) / 2), size, font, rotate, color: rgb(.19,.11,.49) })
    }
    progress((i + 1) / (marks.length + 1), 'Adding mark ' + (i + 1))
  }
  return { files: [await outputPdf(doc, 'annotated.pdf', doc.getPageCount())] }
}
