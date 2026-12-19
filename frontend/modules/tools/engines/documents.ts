import { PDFDocument } from 'pdf-lib'
import { validateFile } from '../../preview/policy'

export async function readPdf(file: File) {
  const error = await validateFile(file)
  if (error) throw new Error(error)
  try {
    const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: true })
    if (!pdf.getPageCount()) throw new Error('Empty PDF')
    return pdf
  } catch (err) {
    if (err instanceof Error && /encrypted/i.test(err.message)) throw new Error('This operation needs an unencrypted PDF. The Preview page can open password-protected files.')
    throw new Error('This PDF could not be read. Choose a valid document.')
  }
}

export async function outputPdf(doc: PDFDocument, name: string, expected: number) {
  const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false, addDefaultPage: false })
  if (bytes.length > 30 * 1024 * 1024) throw new Error('This result exceeds the 30 MiB per-file limit.')
  const checked = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true })
  if (checked.getPageCount() !== expected || expected < 1) throw new Error('Output page validation failed.')
  return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' })
}
