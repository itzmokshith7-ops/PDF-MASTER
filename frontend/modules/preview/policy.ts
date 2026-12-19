import manifest from './manifest.json'

export const { maxMiB, maxPages } = manifest.limits
export const maxBytes = maxMiB * 1024 * 1024

export function fileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? (bytes / (1024 * 1024)).toFixed(1) + ' MiB'
    : Math.ceil(bytes / 1024) + ' KiB'
}

export async function validateFile(file: File) {
  if (!file.size) return 'This file is empty. Choose a PDF with at least one page.'
  if (file.size > maxBytes) return `This PDF exceeds the ${maxMiB} MiB preview limit.`
  const header = await file.slice(0, 1024).text()
  if (!/%PDF-\d\.\d/.test(header)) return 'This file has no PDF header. Choose a PDF document.'
  return null
}
