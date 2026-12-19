import { PageSizes, PDFDocument, PDFName, PDFPage } from 'pdf-lib'
import type { Progress, Settings, Tool } from '../types'
import { outputPdf } from './documents'
import { pageIndices } from './pages'

type Slot = { source: number; index: number } | { blank: true }
const fromSource = (source: number, indices: number[]) => indices.map(index => ({ source, index }))

function integer(value: string, min: number, max: number, label: string) {
  const number = Number(value)
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(number) || number < min || number > max)
    throw new Error(`${label} must be between ${min} and ${max}.`)
  return number
}

function boundary(value: string, count: number) {
  return value.trim().toLowerCase() === 'end' ? count : integer(value, 0, count, 'Insertion position')
}

function planPages(tool: Tool, docs: PDFDocument[], settings: Settings): Slot[] {
  const base = fromSource(0, docs[0].getPageIndices())
  const count = base.length
  const limit = tool.limits.maxPages
  function checkCount(total: number) {
    if (total > limit) throw new Error(`The result would have ${total} pages. The limit is ${limit} pages per result.`)
  }
  switch (tool.id) {
    case 'extract': return fromSource(0, pageIndices(settings.pages, count))
    case 'reverse': return base.reverse()
    case 'duplicate': {
      const chosen = new Set(pageIndices(settings.pages, count))
      const copies = integer(settings.copies, 1, limit - 1, 'Extra copies')
      checkCount(count + chosen.size * copies)
      return base.flatMap(page => chosen.has(page.index) ? Array<Slot>(copies + 1).fill(page) : [page])
    }
    case 'insert-blank': {
      const position = boundary(settings.after, count)
      const blanks = integer(settings.count, 1, limit - 1, 'Blank page count')
      checkCount(count + blanks)
      return [...base.slice(0, position), ...Array<Slot>(blanks).fill({ blank: true }), ...base.slice(position)]
    }
    case 'insert-pages':
    case 'replace-pages': {
      const donor = fromSource(1, pageIndices(settings.donorPages, docs[1].getPageCount()))
      if (tool.id === 'insert-pages') {
        const position = boundary(settings.after, count)
        base.splice(position, 0, ...donor)
      } else {
        if (!/^(all|\d+(?:\s*-\s*\d+)?)$/i.test(settings.target.trim()))
          throw new Error('Choose one consecutive base range, one page or all.')
        const target = pageIndices(settings.target, count)
        base.splice(target[0], target.length, ...donor)
      }
      return base
    }
    case 'interleave': {
      const second = fromSource(1, docs[1].getPageIndices())
      if (settings.direction === 'Reverse') second.reverse()
      const slots: Slot[] = []
      for (let i = 0; i < Math.max(count, second.length); i++) {
        if (i < count) slots.push(base[i])
        if (i < second.length) slots.push(second[i])
      }
      return slots
    }
    default: throw new Error('Unknown page operation.')
  }
}

function blankPage(out: PDFDocument, size: string, adjacent: PDFPage) {
  if (size === 'A4 portrait') return out.addPage(PageSizes.A4)
  if (size === 'US Letter portrait') return out.addPage(PageSizes.Letter)
  const media = adjacent.getMediaBox()
  const crop = adjacent.getCropBox()
  const page = out.addPage([media.width, media.height])
  page.setMediaBox(media.x, media.y, media.width, media.height)
  page.setCropBox(crop.x, crop.y, crop.width, crop.height)
  page.setRotation(adjacent.getRotation())
  const unit = PDFName.of('UserUnit')
  const value = adjacent.node.lookup(unit)
  if (value) page.node.set(unit, value.clone(out.context))
  return page
}

export async function assemblePages(tool: Tool, docs: PDFDocument[], settings: Settings, progress: Progress) {
  const plan = planPages(tool, docs, settings)
  if (plan.length > tool.limits.maxPages) throw new Error('Result exceeds the page limit.')
  const output = await PDFDocument.create()
  const copies = new Map<number, PDFPage>()
  // One copy operation per source keeps fonts and image streams shared.
  for (const [source, doc] of docs.entries()) {
    const indices: number[] = []
    const positions: number[] = []
    plan.forEach((slot, position) => {
      if ('source' in slot && slot.source === source) {
        indices.push(slot.index)
        positions.push(position)
      }
    })
    const pages = await output.copyPages(doc, indices)
    pages.forEach((page, i) => copies.set(positions[i], page))
    progress((source + 1) / (docs.length + 1), 'Copying selected pages')
  }
  let adjacent = docs[0].getPage(0)
  for (const [position, slot] of plan.entries()) {
    if ('blank' in slot) blankPage(output, settings.size, adjacent)
    else {
      adjacent = docs[slot.source].getPage(slot.index)
      output.addPage(copies.get(position)!)
    }
  }
  progress(.95, 'Validating result')
  return { files: [await outputPdf(output, tool.id + '.pdf', plan.length)] }
}
