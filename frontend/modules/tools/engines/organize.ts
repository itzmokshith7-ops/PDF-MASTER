import { degrees, PDFDocument } from 'pdf-lib'
import { assemblePages } from './pageAssembly'
import { outputPdf } from './documents'
import { pageIndices } from './pages'
import type { Progress, Settings, Tool } from '../types'

async function copyPages(doc: PDFDocument, selection: number[], name: string) {
  const output = await PDFDocument.create()
  for (const page of await output.copyPages(doc, selection)) output.addPage(page)
  return outputPdf(output, name, selection.length)
}

export async function organize(tool: Tool, docs: PDFDocument[], settings: Settings, progress: Progress) {
  const doc = docs[0]
  const count = doc.getPageCount()
  if (tool.id === 'merge') {
    const merged = await PDFDocument.create()
    for (const [i, source] of docs.entries()) {
      for (const page of await merged.copyPages(source, source.getPageIndices())) merged.addPage(page)
      progress((i + 1) / (docs.length + 1), 'Merging document ' + (i + 1))
    }
    return { files: [await outputPdf(merged, 'merged.pdf', docs.reduce((sum, d) => sum + d.getPageCount(), 0))] }
  }
  if (tool.id === 'split') {
    const groups = settings.groups.trim().toLowerCase() === 'each'
      ? doc.getPageIndices().map(i => [i]) : settings.groups.split(';').map(group => pageIndices(group, count))
    if (groups.length > tool.limits.maxOutputs || groups.reduce((n, g) => n + g.length, 0) > tool.limits.maxPages)
      throw new Error('Use fewer groups. A split supports 100 files and 500 output pages.')
    const files: File[] = []
    let total = 0
    for (const [i, group] of groups.entries()) {
      const file = await copyPages(doc, group, 'part-' + String(i + 1).padStart(3, '0') + '.pdf')
      total += file.size
      if (total > 64 * 1024 * 1024) throw new Error('The combined results exceed 64 MiB. Select fewer pages.')
      files.push(file)
      progress((i + 1) / groups.length, 'Writing part ' + (i + 1))
    }
    return { files }
  }
  if (!['rotate', 'delete', 'reorder'].includes(tool.id)) return assemblePages(tool, docs, settings, progress)
  const selected = pageIndices(tool.id === 'reorder' ? settings.order : settings.pages, count)
  if (tool.id === 'rotate') {
    for (const i of selected) {
      const page = doc.getPage(i)
      page.setRotation(degrees((page.getRotation().angle + Number(settings.angle)) % 360))
    }
    return { files: [await outputPdf(doc, 'rotated.pdf', count)] }
  }
  if (tool.id === 'delete') {
    const keep = doc.getPageIndices().filter(i => !selected.includes(i))
    if (!keep.length) throw new Error('Keep at least one page.')
    return { files: [await copyPages(doc, keep, 'remaining-pages.pdf')] }
  }
  if (selected.length !== count) throw new Error('Include every page exactly once in the new order.')
  return { files: [await copyPages(doc, selected, 'reordered.pdf')] }
}
