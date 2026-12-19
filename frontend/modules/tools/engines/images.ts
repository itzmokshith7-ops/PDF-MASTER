import { PDFDocument } from 'pdf-lib'
import { outputPdf } from './documents'
import type { Progress, Source } from '../types'

function dimensions(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (data.length >= 33 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      view.getUint32(8) === 13 && view.getUint32(12) === 0x49484452) {
    return { type: 'png', w: view.getUint32(16), h: view.getUint32(20) }
  }
  if (data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2
    while (offset + 4 <= data.length && data[offset++] === 0xff) {
      while (data[offset] === 0xff) offset++
      const marker = data[offset++]
      if (marker === 0xda || marker === 0xd9 || offset + 2 > data.length) break
      const size = view.getUint16(offset)
      if (size < 2 || offset + size > data.length) break
      if ([0xc0, 0xc1, 0xc2].includes(marker) && size >= 8)
        return { type: 'jpeg', w: view.getUint16(offset + 5), h: view.getUint16(offset + 3) }
      offset += size
    }
  }
  throw new Error('Choose a PNG or JPEG image. Its contents must match a supported format.')
}

export async function inspectImage(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const info = dimensions(bytes)
  if (!info.w || !info.h || info.w * info.h > 20_000_000 || Math.max(info.w, info.h) > 12000)
    throw new Error('Images must fit within 20 megapixels and 12,000 pixels per side.')
  const check = await createImageBitmap(file).catch(() => { throw new Error('The image could not be decoded.') })
  check.close()
  return { bytes, ...info }
}

export async function imagesToPdf(sources: Source[], progress: Progress) {
  const doc = await PDFDocument.create()
  for (const [i, source] of sources.entries()) {
    const image = await inspectImage(source.file)
    // PNG keeps alpha. Browser-decoded JPEGs preserve the visible photo orientation.
    let embedded
    if (image.type === 'png') embedded = await doc.embedPng(image.bytes)
    else {
      const bitmap = await createImageBitmap(source.file)
      try {
        // Normalizing via canvas also handles mirrored EXIF orientations.
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('This browser cannot render images.')
        ctx.drawImage(bitmap, 0, 0)
        const normalized = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.94 })
        embedded = await doc.embedJpg(await normalized.arrayBuffer())
      } finally { bitmap.close() }
    }
    const size = embedded.scale(72 / 96)
    doc.addPage([size.width, size.height]).drawImage(embedded, { x: 0, y: 0, ...size })
    progress((i + 1) / (sources.length + 1), 'Embedding image ' + (i + 1))
  }
  return { files: [await outputPdf(doc, 'images.pdf', sources.length)] }
}
