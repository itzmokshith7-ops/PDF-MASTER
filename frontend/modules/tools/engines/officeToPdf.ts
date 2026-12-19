import type { Progress } from '../types'

class StalledImport extends Error {}

// Own the classic worker so Cancel, navigation and timeout can immediately
// terminate synchronous WASM conversion. Message types follow the pinned runtime.
function convert(input: Uint8Array, extension: string, signal: AbortSignal, progress: Progress, retryOnStall: boolean): Promise<Uint8Array> {
  signal.throwIfAborted()
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined')
    throw new Error('Office conversion needs an isolated browser tab. Open the local Vite address directly in Chrome or Edge.')
  const base = new URL(import.meta.env.BASE_URL, location.origin)
  const engine = new URL('office-engine/', base).href
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('office-worker.js', engine))
    let timer: number | undefined
    function watchImport() {
      if (!retryOnStall) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => { stop(); reject(new StalledImport()) }, 35000)
    }
    const stop = () => {
      window.clearTimeout(timer)
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const fail = (message: string) => { stop(); reject(new Error(message)) }
    const abort = () => fail('Conversion canceled.')
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = () => fail('The local Office engine could not start. Restart Vite, then retry.')
    worker.onmessage = ({ data }) => {
      switch (data.type) {
        case 'loaded':
          progress(.05, 'Loading the local Office engine')
          worker.postMessage({ type: 'init', id: 1, sofficeJs: engine + 'soffice.js',
            sofficeWasm: engine + 'soffice.wasm', sofficeData: engine + 'soffice.data',
            sofficeWorkerJs: engine + 'soffice.worker.js' })
          break
        case 'ready': {
          watchImport()
          const data = retryOnStall ? input.slice() : input
          progress(.55, 'Opening Office document')
          worker.postMessage({ type: 'convert', id: 2, inputExt: extension,
            inputData: data, outputFormat: 'pdf' }, [data.buffer as ArrayBuffer])
          break
        }
        case 'progress':
          if (data.id === 2) watchImport()
          progress((data.id === 1 ? .05 : .55) + .4 * Math.min(100, Math.max(0, data.progress.percent)) / 100,
            data.id === 1 ? 'Preparing the local Office engine' : 'Converting document to PDF')
          break
        case 'error': fail('Office conversion failed. Try an unencrypted, supported document.'); break
        case 'result': stop(); resolve(data.data); break
      }
    }
  })
}

export async function officeToPdf(input: Uint8Array, filename: string, signal: AbortSignal, progress: Progress) {
  const extension = filename.split('.').pop()!.toLowerCase()
  let bytes: Uint8Array
  try {
    bytes = await convert(input, extension, signal, progress, true)
  } catch (error) {
    if (!(error instanceof StalledImport)) throw error
    signal.throwIfAborted()
    progress(.05, 'Restarting the local Office engine')
    bytes = await convert(input, extension, signal, progress, false)
  }
  if (bytes.byteLength > 30 * 1024 * 1024) throw new Error('The PDF exceeds the 30 MiB result limit.')
  const file = new File([new Uint8Array(bytes)], 'converted.pdf', { type: 'application/pdf' })
  return file
}
