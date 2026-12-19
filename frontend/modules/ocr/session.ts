import type { Progress } from '../tools/types'

type ScanLine = {baseline:{y0:number,y1:number},words:{text:string,confidence:number,bbox:{x0:number,y0:number,x1:number,y1:number}}[]}
interface Recognition { text: string; pdf?: Uint8Array; lines?:ScanLine[] }

// The caller submits one page at a time, sharing the English model for one job.
export function ocrSession(signal: AbortSignal) {
  let worker: Worker | undefined
  let pending: ((reason: Error) => void) | undefined
  function close() {
    signal.removeEventListener('abort', close)
    worker?.terminate()
    pending?.(new Error('OCR stopped.'))
    pending = undefined
  }
  signal.addEventListener('abort', close, { once: true })
  function recognize(image: Blob, layer: boolean, report: Progress, layout=false): Promise<Recognition> {
    signal.throwIfAborted()
    worker ??= new Worker(import.meta.env.BASE_URL + 'ocr-engine/ocr-worker.js')
    const current = worker
    return new Promise((resolve, reject) => {
      pending = reject
      function fail() {
        pending = undefined
        reject(new Error('OCR could not read this image or load its local engine. Try a clearer scan and check the local server.'))
      }
      current.onerror = fail
      current.onmessage = ({ data }) => {
        if (data.type === 'progress') {
          const reading = data.status === 'recognizing text'
          report(reading ? .2 + .78 * data.progress : .1, reading ? 'Recognizing English text' : 'Preparing local OCR')
        } else if (data.type === 'result') {
          pending = undefined
          resolve(data)
        } else fail()
      }
      current.postMessage({ image, layer, layout })
    })
  }
  return { recognize, close }
}
