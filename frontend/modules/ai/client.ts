import type { Progress, Settings, Source, Tool } from '../tools/types'
import { loadLocalPdf } from '../preview/pdfEngine'
import { pageIndices } from '../tools/engines/pages'
import { readPages, type Answer, type SourcePage } from './source'

interface Snapshot { state: string; progress: number; message: string; result?: { items: Answer[]; note: string } }
const api = '/api/v1/ai/jobs'
function watch(url: string, signal: AbortSignal, progress: Progress): Promise<NonNullable<Snapshot['result']>> {
  return new Promise((resolve,reject) => {
    signal.throwIfAborted()
    const stream = new EventSource(url + '/events')
    function stop() { stream.close(); signal.removeEventListener('abort', abort) }
    function abort() { stop(); reject(new Error('Canceled.')) }
    signal.addEventListener('abort', abort, {once:true})
    stream.onmessage = event => {
      try {
        const data: Snapshot = JSON.parse(event.data)
        progress(.15 + .82 * data.progress, data.message)
        if (data.state === 'running') return
        stop()
        if (data.state === 'done' && data.result) resolve(data.result)
        else reject(new Error(data.message || 'The local job stopped.'))
      } catch { stop(); reject(new Error('The local AI API returned an unreadable progress event.')) }
    }
    stream.onerror = () => { stop(); reject(new Error('Lost the local AI connection. Check FastAPI and retry.')) }
  })
}

function checkCitations(items: Answer[], pages: SourcePage[]) {
  for (const item of items) {
    const {page,start,quote} = item.citation
    const source = pages.find(p => p.page === page)
    if (!source || !Number.isInteger(start) || start < 0 || !quote || source.text.slice(start,start+quote.length) !== quote)
      throw new Error('The citation did not match the selected PDF. Run the job again.')
  }
}

export async function runAi(tool: Tool, source: Source, settings: Settings, signal: AbortSignal, progress: Progress, previous: string) {
  const selected = pageIndices(settings.pages, source.pages)
  if (selected.length > tool.limits.maxSelectedPages!) throw new Error('Select up to 8 pages per local AI run.')
  const mode = tool.id.slice(3)
  const question = (settings.question ?? '').trim()
  if (mode === 'chat' && (!question || question.length > 800)) throw new Error('Enter a question of 1–800 characters.')
  progress(.03, 'Reading selected pages in your browser')
  const data = new Uint8Array(await source.file.arrayBuffer())
  signal.throwIfAborted()
  const task = loadLocalPdf(data)
  let closing: Promise<void> | undefined
  const close = () => closing ??= task.destroy().catch(() => {})
  signal.addEventListener('abort', close, {once:true})
  let pages: SourcePage[]
  try { pages = await readPages(await task.promise, selected, signal) }
  finally { signal.removeEventListener('abort', close); await close() }
  signal.throwIfAborted()
  const body = {mode, pages: pages.map(({page,text})=>({page,text})), question,
    language: settings.language ?? 'English', previous: mode === 'chat' ? previous : ''}
  // Collect the job ID even when canceled during submission, so we can delete it.
  const response = await fetch(api, {method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body), signal:AbortSignal.timeout(15000)}).catch(() => { throw new Error('Start the local FastAPI server and retry.') })
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}))
    throw new Error(typeof reason.detail === 'string' ? reason.detail : 'The local AI API could not accept this job. Check the local backend and your selection.')
  }
  const {id} = await response.json()
  const url = api + '/' + encodeURIComponent(id)
  try {
    const result = await watch(url, signal, progress)
    checkCitations(result.items, pages)
    const sections = result.items.map(item => [item.front, ...(item.choices ?? []).map((c,i) => String.fromCharCode(65+i) + '. ' + c),
      item.correct !== undefined ? 'Correct answer: ' + String.fromCharCode(65+item.correct) : '',
      item.text, 'Page ' + item.citation.page + ' — “' + item.citation.quote + '”'].filter(Boolean).join('\n'))
    const file = new File([[tool.name, question, ...sections, result.note].filter(Boolean).join('\n\n')], mode + '.txt', {type:'text/plain;charset=utf-8'})
    return { files:[file], note:result.note, ai:{ file:source.file, pages, items:result.items, mode } }
  } finally { void fetch(url, {method:'DELETE',keepalive:true}).catch(() => {}) }
}
