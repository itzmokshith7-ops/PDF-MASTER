import { strFromU8, unzipSync, zipSync } from 'fflate'

const formats: Record<string, [string, string]> = {
  docx: ['word/document.xml', 'wordprocessingml.document'],
  xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet'],
  pptx: ['ppt/presentation.xml', 'presentationml.presentation'],
}
const MiB = 1024 * 1024

// Perform both passes off the UI thread. Before handing data to LibreOffice,
// reconstruct a bounded package from the parts accepted by the ZIP reader.
export async function readOfficePackage(file: File, prepare: boolean) {
  const suffix = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!Object.hasOwn(formats, suffix)) throw new Error('Choose a DOCX, XLSX or PPTX file.')
  const [mainPart, contentType] = formats[suffix]
  if (!file.size || file.size > 10 * MiB) throw new Error('Choose an Office file up to 10 MiB.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4)
    throw new Error('Choose an unencrypted Office Open XML document with a valid ZIP header.')
  let total = 0
  const names = new Set<string>()
  const parts = unzipSync(bytes, { filter(entry) {
    const { name, originalSize } = entry
    total += originalSize
    if (names.size >= 2000 || total > 40 * MiB || originalSize > 20 * MiB)
      throw new Error('The expanded Office package exceeds the local processing limit.')
    if (!name || names.has(name) || /(^\/|\\|:|\x00|(^|\/)\.\.?([/]|$))/.test(name) ||
        name.split('/').some(part => ['__proto__','constructor','prototype'].includes(part)))
      throw new Error('This Office package has an invalid part name.')
    names.add(name)
    if (/vbaproject|activex|(^|\/)embeddings\//i.test(name))
      throw new Error('Use an Office document without macros or embedded programs.')
    if (name === '[Content_Types].xml' && originalSize > MiB)
      throw new Error('The Office content type manifest is too large.')
    return prepare || name === '[Content_Types].xml'
  } })
  const manifest = parts['[Content_Types].xml']
  const mime = 'application/vnd.openxmlformats-officedocument.' + contentType + '.main+xml'
  if (!manifest || !names.has(mainPart) || !names.has('_rels/.rels') ||
      !strFromU8(manifest).includes(mime) || /macroEnabled/i.test(strFromU8(manifest)))
    throw new Error('The file contents do not match its Office format.')
  return prepare ? zipSync(parts, { level: 0 }) : undefined
}
