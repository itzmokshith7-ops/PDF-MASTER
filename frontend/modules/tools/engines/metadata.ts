import { PDFDocument } from 'pdf-lib'
import { validateFile } from '../../preview/policy'

export async function inspectLockedPdf(file: File) {
  const issue = await validateFile(file)
  if (issue) throw new Error(issue)
  let doc: PDFDocument
  try { doc = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false }) }
  catch { throw new Error('Choose a readable, password-protected PDF.') }
  if (!doc.isEncrypted) throw new Error('This PDF is already unencrypted.')
}

export function metadataReport(doc: PDFDocument) {
  function field(get: () => string | undefined) {
    try { return get()?.slice(0, 16384) ?? null } catch { return null }
  }
  const report = { pages: doc.getPageCount(), title: field(() => doc.getTitle()), author: field(() => doc.getAuthor()),
    subject: field(() => doc.getSubject()), keywords: field(() => doc.getKeywords()), creator: field(() => doc.getCreator()),
    producer: field(() => doc.getProducer()), created: field(() => doc.getCreationDate()?.toISOString()),
    modified: field(() => doc.getModificationDate()?.toISOString()) }
  const text = JSON.stringify(report, null, 2)
  return { files: [new File([text], 'document-properties.json', { type: 'application/json' })], previewText: text }
}
