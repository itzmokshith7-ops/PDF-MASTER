import { transformImage } from '../../images/transformImage'
import { readOfficePackage } from './officePackage'
import { inspectLockedPdf, metadataReport } from './metadata'
import { annotate } from './annotate'
import { PDFName } from 'pdf-lib'
import { zipSync } from 'fflate'
import type { Request, Progress } from '../types'
import { readPdf } from './documents'
import { imagesToPdf, inspectImage } from './images'
import { organize } from './organize'
import { addMarks } from './marks'

const progress: Progress = (fraction, message) => self.postMessage({ type: 'progress', fraction, message })
async function execute(request: Request) {
  if (request.action === 'count-pages') return (await readPdf(request.file)).getPageCount()
  if (request.action === 'prepare-office') return readOfficePackage(request.file, true)
  if (request.action === 'archive') {
    const entries: Record<string, Uint8Array> = {}
    for (const file of request.files) entries[file.name] = new Uint8Array(await file.arrayBuffer())
    return new File([new Uint8Array(zipSync(entries, { level: 0 }))], 'results.zip', { type: 'application/zip' })
  }
  const { tool } = request
  if (request.action === 'inspect') {
    const sources = []
    for (const [i, file] of request.files.entries()) {
      progress(i / request.files.length, 'Checking file ' + (i + 1))
      let pages = 1
      if (tool.inputs.kind === 'images') await inspectImage(file)
      else if (tool.inputs.kind === 'office') { await readOfficePackage(file, false); pages = 0 }
      else if (tool.id === 'unlock') { await inspectLockedPdf(file); pages = 0 }
      else pages = (await readPdf(file)).getPageCount()
      sources.push({ file, pages })
    }
    return sources
  }
  const { sources, settings } = request
  if (tool.engine === 'canvas') return transformImage(tool.id, sources[0].file, settings, progress)
  if (tool.id === 'images-to-pdf') return imagesToPdf(sources, progress)
  const docs = []
  for (const source of sources) docs.push(await readPdf(source.file))
  const doc = docs[0]
  if (tool.id === 'annotate') return annotate(doc, settings.marks, progress)
  if (tool.id === 'inspect-metadata') return metadataReport(doc)
  if (tool.id === 'compress') {
    const original = sources[0].file
    const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false })
    const smaller = bytes.byteLength < original.size
    const file = new File([smaller ? new Uint8Array(bytes) : original], 'compressed.pdf', { type: 'application/pdf' })
    if ((await readPdf(file)).getPageCount() !== doc.getPageCount()) throw new Error('Compression validation failed.')
    const note = smaller ? `Saved ${original.size - file.size} bytes (${((1 - file.size / original.size) * 100).toFixed(1)}%).`
      : 'Repacking did not reduce the size. The download contains the original bytes.'
    return { files: [file], note }
  }
  if (tool.category === 'edit') return addMarks(tool.id, doc, settings, progress)
  if (tool.id !== 'rotate' && docs.some(d => d.catalog.has(PDFName.of('AcroForm')) && d.getForm().getFields().length))
    throw new Error('Page copying requires a PDF with static pages. Save a flattened copy of this form first.')
  return organize(tool, docs, settings, progress)
}

self.onmessage = async (event: MessageEvent<Request>) => {
  try {
    const result = await execute(event.data)
    self.postMessage({ type: 'done', result })
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Processing failed.' })
  }
}
