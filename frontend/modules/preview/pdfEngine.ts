import { getDocument, GlobalWorkerOptions, version } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl
const assets = new URL(import.meta.env.BASE_URL + 'pdfjs/' + version + '/', location.origin).href

export function loadLocalPdf(data: Uint8Array) {
  return getDocument({
    data, cMapUrl: assets + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: assets + 'standard_fonts/', wasmUrl: assets + 'wasm/',
    iccUrl: assets + 'iccs/', useWorkerFetch: true, enableXfa: false, verbosity: 0,
    maxImageSize: 32_000_000, canvasMaxAreaInBytes: 32_000_000, stopAtErrors: true,
  })
}
