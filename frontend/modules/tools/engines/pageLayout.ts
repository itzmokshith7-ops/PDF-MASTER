import type { PDFPage } from 'pdf-lib'

export function layout(page: PDFPage, rect = page.getCropBox()) {
  const angle = ((page.getRotation().angle % 360) + 360) % 360
  const swapped = angle === 90 || angle === 270
  function point(u: number, v: number) {
    if (angle === 90) return { x: rect.x + rect.width - v, y: rect.y + u }
    if (angle === 180) return { x: rect.x + rect.width - u, y: rect.y + rect.height - v }
    if (angle === 270) return { x: rect.x + v, y: rect.y + rect.height - u }
    return { x: rect.x + u, y: rect.y + v }
  }
  return { width: swapped ? rect.height : rect.width, height: swapped ? rect.width : rect.height, point, angle }
}
