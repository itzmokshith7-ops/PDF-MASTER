import { useEffect, useRef, useState } from 'react'
import { CitedResults } from '../../ai/CitedResults'
import { Download } from 'lucide-react'
import { SelectedDocument } from '../../preview/PreviewPage'
import { fileSize } from '../../preview/policy'
import type { Result } from '../types'

function useFileUrl(file: File | undefined) {
  const [entry, setEntry] = useState<{ file: File; url: string }>()
  useEffect(() => {
    if (!file) return
    const url = URL.createObjectURL(file)
    setEntry({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])
  return entry?.file === file ? entry?.url : undefined
}

export function Results({ result, reset }: { result: Result; reset: () => void }) {
  const [index, setIndex] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const file = result.files[index]
  const url = useFileUrl(file)
  const zip = useFileUrl(result.archive)
  return <section className="work-card result-card" aria-labelledby="result-title">
    <h2 id="result-title" tabIndex={-1} ref={heading}>Result</h2>
    {result.note && <p role="status">{result.note}</p>}
    {result.entries && <ol className="batch-report" aria-label="Batch results">
      {result.entries.map((entry,i) => <li key={i}>
        <strong>{i+1}. {entry.input}</strong>
        <span>{entry.output ?? 'Failed'} · {entry.message}</span>
      </li>)}
    </ol>}
    {file && <>
    <div className="result-bar">
      {result.files.length > 1 ? <label>Preview file <select value={index} onChange={e => setIndex(Number(e.target.value))}>
        {result.files.map((f, i) => <option key={f.name} value={i}>{f.name}</option>)}</select></label> : <strong>{file.name}</strong>}
      <span>{fileSize(file.size)}</span>
      <a className="primary-action" href={url} download={file.name}><Download size={16} /> Download file</a>
      {result.archive && <a className="basic-button" href={zip} download={result.archive.name}>Download all as ZIP</a>}
    </div>
    {result.ai ? <CitedResults data={result.ai} /> : file.type === 'application/pdf' ? <SelectedDocument key={index} file={file} />
      : result.previewText !== undefined ? <pre className="text-result" aria-label="Extracted text preview">{result.previewText}</pre>
      : <img src={url} className="output-image" alt={'Preview of ' + file.name} />}
    </>}
    <button className="basic-button reset-tool" onClick={reset}>Process another</button>
  </section>
}
