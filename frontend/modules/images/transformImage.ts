import type { Progress, Settings } from '../tools/types'

export async function transformImage(id: string, file: File, opts: Settings, progress: Progress) {
  // Intake already checked the signature, dimensions and decode before admitting this immutable File.
  const bitmap = await createImageBitmap(file)
  let canvas: OffscreenCanvas | undefined
  try {
    let x = 0, y = 0, w = bitmap.width, h = bitmap.height
    let width = w, height = h, angle = 0
    if (id === 'crop-image') {
      const left = Number(opts.left), top = Number(opts.top)
      const right = left + Number(opts.width), bottom = top + Number(opts.height)
      if (right > 100 || bottom > 100) throw new Error('The crop extends outside the image. Reduce its position or size.')
      x = Math.floor(w * left / 100)
      y = Math.floor(h * top / 100)
      width = Math.ceil(w * right / 100) - x
      height = Math.ceil(h * bottom / 100) - y
      w = width
      h = height
    } else if (id === 'resize-image') {
      width = Number(opts.width)
      height = Math.max(1, Math.round(h * width / w))
    } else if (id === 'rotate-image') {
      angle = Number(opts.degrees)
      if (angle !== 180) [width, height] = [h, w]
    } else throw new Error('Unknown image operation.')
    if (width * height > 20_000_000 || Math.max(width, height) > 12000)
      throw new Error('The result exceeds 20 megapixels or 12,000 pixels on one side. Choose a smaller size.')
    canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser cannot render images.')
    const jpeg = opts.format === 'JPEG'
    if (jpeg) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.translate(width / 2, height / 2)
    ctx.rotate(angle * Math.PI / 180)
    const swapped = angle === 90 || angle === 270
    const dw = swapped ? height : width, dh = swapped ? width : height
    ctx.drawImage(bitmap, x, y, w, h, -dw / 2, -dh / 2, dw, dh)
    progress(.7, 'Encoding image')
    const type = jpeg ? 'image/jpeg' : 'image/png'
    const blob = await canvas.convertToBlob({ type, quality: .92 })
    if (blob.size > 30 * 1024 * 1024) throw new Error('The output exceeds 30 MiB. Try JPEG or a smaller size.')
    const check = await createImageBitmap(blob)
    const valid = blob.type === type && check.width === width && check.height === height
    check.close()
    if (!valid) throw new Error('Output image validation failed.')
    return { files: [new File([blob], id + (jpeg ? '.jpg' : '.png'), { type })], note: width + ' × ' + height + ' pixels' }
  } finally {
    bitmap.close()
    if (canvas) canvas.width = canvas.height = 0
  }
}
