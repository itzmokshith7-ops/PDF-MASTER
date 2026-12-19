import {lazy,Suspense} from 'react'
const Advanced=lazy(()=>import('./Advanced'))
import { Studio } from './Studio'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useDropzone } from 'react-dropzone'
import { ArrowDown, ArrowLeft, ArrowUp, FolderOpen, LockKeyhole, X } from 'lucide-react'
import { fileSize } from '../preview/policy'
import { Builder } from '../workflows/Builder'
import { newStep } from '../workflows/model'
import { AiSetup } from '../ai/AiSetup'
import { toolById, tools } from './registry'
import { runTool, workerJob } from './jobs'
import { Results } from './components/Results'
import { ToolSettings } from './components/ToolSettings'
import type { Result, Settings, Source, Tool } from './types'
import './tools.css'

const inputDisplay = {
  images: { accept: '.jpg,.jpeg,.png,image/jpeg,image/png', label: 'PNG or JPEG images' },
  pdf: { accept: '.pdf,application/pdf', label: 'PDF files' },
  office: { accept: '.docx,.xlsx,.pptx', label: 'Word, Excel or PowerPoint file' },
}
function defaults(tool: Tool): Settings {
  return Object.fromEntries(tool.options.map(option => [option.key, option.default]))
}

function Workspace({ tool: initial }: { tool: Tool }) {
  const [tool, setTool] = useState(initial)
  const workflow = tool.engine === 'pipeline'
  const batch = tool.category === 'batch' || workflow
  const [steps,setSteps] = useState(()=>['compress','page-numbers'].map(newStep))
  const ai = tool.category === 'ai'
  const [history, setHistory] = useState<{pages:string; question:string; answer:string}[]>([])
  function changeMode(next: Tool) {
    setTool(next)
    setSettings({...defaults(next), pages:settings.pages})
    clearResult()
  }
  const [sourceRevision, setSourceRevision] = useState(0)
  const [sources, setSources] = useState<Source[]>([])
  const [settings, setSettings] = useState(() => defaults(tool))
  const past = history.filter(h=>h.pages === settings.pages)
  const [result, setResult] = useState<Result>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [fraction, setFraction] = useState(0)
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => {
    const job = active.current
    active.current = null
    job?.abort()
  }, [])
  function clearResult() { setResult(undefined); setError('') }
  function reset() { setHistory([]); setSources([]); setSettings(defaults(tool)); clearResult(); setStatus('') }
  async function perform(message: string, work: (signal: AbortSignal, update: (n: number, text: string) => void) => Promise<void>) {
    if (active.current) return
    const ctrl = new AbortController()
    active.current = ctrl
    clearResult(); setBusy(true); setStatus(message); setFraction(0)
    const timeout = window.setTimeout(() => ctrl.abort(new Error('The operation timed out. Try fewer or smaller files.')), ai || batch ? 480000 : 120000)
    const onAbort = () => {
      window.clearTimeout(timeout)
      if (active.current !== ctrl) return
      active.current = null
      setBusy(false)
      setStatus('')
      setError(ctrl.signal.reason?.message || 'Canceled.')
    }
    ctrl.signal.addEventListener('abort', onAbort, { once: true })
    try {
      await work(ctrl.signal, (n, text) => { if (!ctrl.signal.aborted) { setFraction(n); setStatus(text) } })
    } catch (failure) {
      if (active.current === ctrl) setError(ctrl.signal.aborted ? ctrl.signal.reason?.message || 'Canceled.' :
        failure instanceof Error ? failure.message : 'Processing failed.')
    } finally {
      window.clearTimeout(timeout)
      ctrl.signal.removeEventListener('abort', onAbort)
      if (active.current === ctrl) { active.current = null; setBusy(false); setStatus('') }
    }
  }

  function add(files: File[]) {
    if (active.current) return
    const prior = tool.inputs.maxFiles === 1 ? [] : sources
    if (!files.length || prior.length + files.length > tool.inputs.maxFiles) {
      setError('Choose up to ' + tool.inputs.maxFiles + ' file(s) for this tool.'); return
    }
    if ([...prior.map(s => s.file), ...files].reduce((n, f) => n + f.size, 0) > tool.limits.maxInputMiB * 1024 * 1024) {
      setError('The combined input exceeds ' + tool.limits.maxInputMiB + ' MiB.'); return
    }
    if (batch) {
      clearResult()
      setSources([...prior, ...files.map(file => ({file, pages:0}))])
      return
    }
    void perform('Checking files', async (signal, progress) => {
      const checked = await workerJob<Source[]>({ action:'inspect', tool, files }, signal, progress)
      const next = [...prior, ...checked]
      if (next.reduce((n,s) => n + s.pages, 0) > tool.limits.maxPages) throw new Error('The job exceeds ' + tool.limits.maxPages + ' pages.')
      signal.throwIfAborted()
      setHistory([])
      setSources(next)
      setSourceRevision(revision => revision + 1)
      if (ai || tool.id === 'annotate' || tool.engine === 'qpdf-wasm') setSettings(defaults(tool))
      if (tool.id === 'reorder') setSettings({ order: Array.from({length: next[0].pages}, (_,i) => i + 1).join(',') })
    })
  }
  const {getRootProps, getInputProps, open, isDragActive} = useDropzone({ onDrop: add, noClick: true, noKeyboard: true, disabled: busy, useFsAccessApi: false })
  function process() {
    void perform('Starting local job', async (signal, progress) => {
      for (const opt of tool.options) {
        const v = settings[opt.key]
        if (opt.type === 'number' && (!/^\d+$/.test(v) || Number(v) < opt.min! || Number(v) > opt.max!))
          throw new Error(`Choose a ${opt.label.toLowerCase()} between ${opt.min} and ${opt.max}.`)
      }
      let output: Result
      if (batch) {
        const { runBatch } = await import('../batch/runBatch')
        output = await runBatch(tool, sources, settings, signal, progress, workflow ? steps : undefined)
      } else if (ai) {
        const { runAi } = await import('../ai/client')
        const last = past.at(-1)
        const previous = last ? (last.question + '\n' + last.answer).slice(0,1200) : ''
        output = await runAi(tool, sources[0], settings, signal, progress, previous)
        signal.throwIfAborted()
        if (tool.id === 'ai-chat' && output.ai?.items.length) {
          const turn = {pages:settings.pages, question:settings.question, answer:output.ai.items.map(i=>i.text).join(' ')}
          setHistory(turns=>[...turns.slice(-5), turn])
        }
      } else output = await runTool(tool, sources, settings, signal, progress)
      signal.throwIfAborted()
      if (tool.engine === 'qpdf-wasm') setSettings(defaults(tool))
      setResult(output)
    })
  }
  function move(from: number, to: number) {
    clearResult()
    const next = [...sources]
    next.splice(to, 0, next.splice(from, 1)[0])
    setSources(next)
  }
  return <div className="tool-work">
    <Link className="tool-back" to="/tools"><ArrowLeft size={15} /> All tools</Link>
    <div className="preview-heading"><div><h1>{tool.name}</h1><p className="lead">{tool.description}</p></div>
      <span className="local-badge"><LockKeyhole size={15} /> {ai ? 'Local AI on this PC' : 'Browser processing'}</span></div>
    <section className="work-card" aria-label="Tool workspace">
      <fieldset disabled={busy} inert={busy}>
        {batch && !workflow && <div className="setting batch-mode">
          <label htmlFor="batch-mode">Batch operation</label>
          <select id="batch-mode" value={tool.id} onChange={event => {
            const next = toolById.get(event.target.value)!
            setTool(next)
            setSettings(defaults(next))
            clearResult()
          }}>
            {tools.filter(item => item.category === 'batch').map(item =>
              <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </div>}
        {ai && <AiSetup tool={tool} change={changeMode}/>}
        <div {...getRootProps({className: 'tool-drop' + (isDragActive ? ' active' : ''), role:'region','aria-label':'Input files'})}>
          <input {...getInputProps({accept: inputDisplay[tool.inputs.kind].accept, 'aria-label':'Input files'})} />
          <div><h2>{inputDisplay[tool.inputs.kind].label}</h2>
            <p>Drop {tool.inputs.maxFiles === 1 ? 'one file' : 'files'} here · {tool.limits.maxInputMiB} MiB total</p></div>
          <button className="basic-button" type="button" onClick={open}><FolderOpen size={16} />
            {sources.length && tool.inputs.maxFiles === 1 ? 'Replace file' : 'Choose files'}</button>
        </div>
        {batch && <p className="batch-limits">Up to {tool.inputs.maxFiles} PDFs and {tool.limits.maxPages} pages total. Files are checked individually when you start.</p>}
        {sources.length > 0 && <ol className="source-list">{sources.map(({ file, pages }, i) => <li key={i}>
          <div><strong>{file.name}</strong><small>{tool.inputs.roles && tool.inputs.roles[i] + ' · '}{fileSize(file.size)}{pages > 0 && ' · ' + pages + (pages === 1 ? ' page' : ' pages')}</small></div>
          {tool.inputs.maxFiles > 1 && <><button disabled={!i} type="button" aria-label={'Move file ' + (i+1) + ' earlier'} onClick={() => move(i,i-1)}><ArrowUp size={15}/></button>
            <button disabled={i === sources.length - 1} type="button" aria-label={'Move file ' + (i+1) + ' later'} onClick={() => move(i,i+1)}><ArrowDown size={15}/></button></>}
          <button type="button" aria-label={'Remove file ' + (i+1)} onClick={() => { clearResult(); setHistory([]); if (ai || tool.engine === 'qpdf-wasm') setSettings(defaults(tool)); setSources(sources.filter((_,j) => j !== i)) }}><X size={15}/></button>
        </li>)}</ol>}
        {tool.id === 'ai-chat' && past.length > 0 && <details className="ai-transcript"><summary>Recent questions ({past.length})</summary>
          {past.map((h,i)=><div key={i}><strong>{h.question}</strong><p>{h.answer}</p></div>)}</details>}
        {workflow && <Builder steps={steps} change={next=>{ clearResult(); setSteps(next) }}/>}
        <ToolSettings key={sourceRevision} file={sources[0]?.file} tool={tool} settings={settings} count={sources[0]?.pages ?? 0}
          change={(key,value) => { clearResult(); setSettings({...settings,[key]:value}) }} />
        <button type="button" className="primary-action process-action" disabled={busy || sources.length < tool.inputs.minFiles} onClick={process}>{workflow ? 'Run workflow' : ai ? 'Run local AI' : batch ? 'Run batch' : 'Process files'}</button>
      </fieldset>
      {busy && <div className="job-progress"><progress value={fraction} max={1} aria-label="Job progress" /><span role="status">{status}</span>
        <button className="basic-button" onClick={() => active.current?.abort(new Error('Canceled. Your inputs are ready to use again.'))}>Cancel</button></div>}
      {error && <p className="tool-error" role="alert">{error}</p>}
    </section>
    {result && <Results result={result} reset={reset} />}
  </div>
}

export default function ToolPage({ workflow = false, batch = false, editor = false, ai = false }: { workflow?: boolean; batch?: boolean; editor?: boolean; ai?: boolean }) {
  const { id = '' } = useParams()
  const tool = toolById.get(workflow ? 'workflows' : batch ? 'batch-rotate' : editor ? 'studio' : ai ? 'ai-chat' : id)
  if (tool?.engine==='advanced') return <Suspense fallback={<p>Opening tool…</p>}><Advanced key={tool.id} tool={tool}/></Suspense>
  if (tool && tool.category === 'edit' && !tool.options.length) return <Studio tool={tool} />
  if (!tool) return <section className="directory"><h1>Tool not found</h1><Link to="/tools">Return to all tools</Link></section>
  return <Workspace key={tool.id} tool={tool} />
}
