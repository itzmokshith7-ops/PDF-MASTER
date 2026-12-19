import { useCallback, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { FileText, FolderOpen, LockKeyhole, Upload, X } from 'lucide-react'
import { fileSize, maxMiB, maxPages } from './policy'
import { usePdfDocument } from './usePdfDocument'
import { PdfReader } from './PdfReader'
import manifest from './manifest.json'
import './preview.css'

export function SelectedDocument({ file }: { file: File }) {
  const state = usePdfDocument(file)
  if (state.kind === 'loading') return <p role="status" className="preview-message">Opening PDF…</p>
  if (state.kind === 'error') return <p role="alert" className="preview-message">{state.message}</p>
  if (state.kind === 'password') return <form className="password-form" onSubmit={event => {
    event.preventDefault()
    const input = event.currentTarget.elements.namedItem('password') as HTMLInputElement
    const password = input.value
    input.value = ''
    state.unlock(password)
  }}>
    <label htmlFor="pdf-password"><LockKeyhole size={17} /> Document password</label>
    <p>{state.incorrect ? 'That password did not open the document. Try again.' : 'Enter the password to open this PDF on your device.'}</p>
    <div><input id="pdf-password" name="password" type="password" autoComplete="off" autoFocus required />
      <button className="primary-action">Open PDF</button></div>
  </form>
  return <PdfReader pdf={state.pdf} />
}

export default function PreviewPage() {
  const [selection, setSelection] = useState<{ file: File; key: number } | null>(null)
  const [issue, setIssue] = useState('')
  const onDrop = useCallback((files: File[]) => {
    if (files.length !== manifest.inputs.maxFiles) { setIssue('Choose one PDF at a time.'); return }
    setIssue('')
    setSelection(previous => ({ file: files[0], key: (previous?.key ?? 0) + 1 }))
  }, [])
  const { getRootProps, getInputProps, open, isDragActive } = useDropzone({
    onDrop, multiple: false, noClick: true, noKeyboard: true, useFsAccessApi: false,
  })
  return <section className="preview-page" aria-labelledby="preview-title">
    <div className="preview-heading"><div>
      <h1 id="preview-title">{manifest.name}</h1>
      <p className="lead">{manifest.description}</p>
    </div><span className="local-badge"><LockKeyhole size={15} /> Browser processing</span></div>
    <div {...getRootProps({ className: 'preview-panel' + (isDragActive ? ' dragging' : ''), role: 'region', 'aria-label': 'PDF file drop area' })}>
      <input {...getInputProps({ accept: manifest.inputs.accept, 'aria-label': 'PDF file' })} />
      {selection ? <>
        <div className="selected-file">
          <span className="module-icon"><FileText size={22} /></span>
          <div className="file-meta"><h2>{selection.file.name}</h2><p>{fileSize(selection.file.size)}</p></div>
          <div className="file-actions"><button type="button" className="basic-button" onClick={open}>Replace PDF</button>
            <button type="button" className="dismiss" aria-label="Close PDF" onClick={() => { setIssue(''); setSelection(null) }}><X size={18} /></button></div>
        </div>
        {issue && <p role="alert" className="preview-message">{issue}</p>}
        <SelectedDocument key={selection.key} file={selection.file} />
      </> : <div className="drop-zone">
        <span className="upload-icon"><Upload size={28} strokeWidth={1.6} /></span>
        <h2>{isDragActive ? 'Drop to open your PDF' : 'Drop a PDF here'}</h2>
        <p>One file at a time · Up to {maxMiB} MiB and {maxPages} pages</p>
        <button type="button" className="primary-action" onClick={open}><FolderOpen size={17} /> Choose PDF</button>
        {issue && <p role="alert">{issue}</p>}
      </div>}
    </div>
  </section>
}
