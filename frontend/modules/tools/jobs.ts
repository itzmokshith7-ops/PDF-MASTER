import type { Progress, Request, Result, Settings, Source, Tool } from './types'

export function workerJob<T>(request: Request, signal: AbortSignal, progress: Progress): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const securityJob = request.action === 'run' && request.tool.engine === 'qpdf-wasm'
    const worker = securityJob
      ? new Worker(import.meta.env.BASE_URL + 'qpdf-engine/security-worker.js')
      : new Worker(new URL('./engines/tool.worker.ts', import.meta.url), { type: 'module' })
    const abort = () => { cleanup(); reject(new Error('Operation canceled.')) }
    const cleanup = () => { worker.terminate(); signal.removeEventListener('abort', abort) }
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') { progress(data.fraction, data.message); return }
      cleanup()
      if (data.type === 'error') reject(new Error(data.message))
      else resolve(data.result)
    }
    worker.onerror = () => { cleanup(); reject(new Error('The browser worker could not complete this operation.')) }
    worker.postMessage(request)
  })
}

export async function runTool(tool: Tool, sources: Source[], settings: Settings, signal: AbortSignal, progress: Progress) {
  const report: Progress = (fraction, message) => progress(.05 + fraction * .85, message)
  let result: Result
  if (tool.engine === 'tesseract.js') {
    const { runOcr } = await import('../ocr/runOcr')
    result = await runOcr(tool, sources[0], settings, signal, report)
  } else if (tool.id === 'office-to-pdf') {
    const { officeToPdf } = await import('./engines/officeToPdf')
    const bytes = await workerJob<Uint8Array>({ action: 'prepare-office', file: sources[0].file }, signal, report)
    const file = await officeToPdf(bytes, sources[0].file.name, signal, report)
    report(.98, 'Checking PDF pages')
    const pages = await workerJob<number>({ action: 'count-pages', file }, signal, report)
    if (pages > tool.limits.maxPages) throw new Error('The converted PDF exceeds the 500-page limit.')
    result = { files: [file] }
  } else if (tool.id === 'pdf-to-text' || tool.id === 'pdf-to-word') {
    const { exportText } = await import('./engines/exportText')
    result = await exportText(tool, sources[0], settings, signal, report)
  } else if (tool.id === 'pdf-to-images') {
    const { exportImages } = await import('./engines/exportImages')
    result = await exportImages(tool, sources[0], settings, signal, report)
  } else result = await workerJob<Result>({ action: 'run', tool, sources, settings }, signal, report)
  if (result.files.length > 1) {
    progress(.94, 'Packing downloads')
    result.archive = await workerJob<File>({ action: 'archive', files: result.files }, signal, report)
  }
  return result
}
