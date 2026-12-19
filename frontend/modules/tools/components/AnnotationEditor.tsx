import { useState } from 'react'
import { PageCanvas } from '../../preview/PageCanvas'
import { usePdfDocument } from '../../preview/usePdfDocument'
import { markHeight, markWidth, readMarks, type PageMark } from '../annotationModel'

interface Props { file: File; value: string; change: (value: string) => void }

export function AnnotationEditor({ file, value, change }: Props) {
  const state = usePdfDocument(file)
  const [page, setPage] = useState(1)
  const [kind, setKind] = useState<PageMark['kind']>('Highlight')
  const [text, setText] = useState('')
  const [left, setLeft] = useState('10')
  const [top, setTop] = useState('10')
  if (state.kind !== 'ready') return <p role="status">{state.kind === 'error' ? state.message : 'Opening page editor…'}</p>
  const pageCount = state.pdf.numPages
  const current = Math.min(page, pageCount)
  const marks = readMarks(value, pageCount)
  const position = { left: Number(left), top: Number(top) }
  const valid = left !== '' && top !== '' && Number.isFinite(position.left) && Number.isFinite(position.top) &&
    position.left >= 0 && position.left <= 100 - markWidth && position.top >= 0 && position.top <= 100 - markHeight
  const draft: PageMark = { page: current, kind, text: text.trim(), ...position }
  function box(mark: PageMark, key: string, draftBox = false) {
    return <span key={key} className={'review-mark ' + (mark.kind === 'Label' ? 'label' : 'highlight') + (draftBox ? ' draft' : '')}
      style={{left: mark.left + '%', top: mark.top + '%', width: markWidth + '%', height: markHeight + '%'}}>
      {mark.kind === 'Label' && mark.text}</span>
  }
  const overlay = <div className="mark-layer" aria-hidden="true" onClick={event => {
    const rect = event.currentTarget.getBoundingClientRect()
    setLeft(String(Math.round(Math.min(100 - markWidth, Math.max(0, 100 * (event.clientX - rect.left) / rect.width)))))
    setTop(String(Math.round(Math.min(100 - markHeight, Math.max(0, 100 * (event.clientY - rect.top) / rect.height)))))
  }}>
    {marks.map((mark,i) => mark.page === current && box(mark, String(i)))}
    {valid && box(draft, 'draft', true)}
  </div>
  return <section className="review-editor" aria-label="Page editor">
    <div className="review-controls">
      <label>Editor page<select value={current} onChange={e => setPage(Number(e.target.value))}>
        {Array.from({length: pageCount}, (_,i) => <option key={i} value={i+1}>Page {i+1}</option>)}
      </select></label>
      <label>Mark type<select value={kind} onChange={e => setKind(e.target.value as PageMark['kind'])}>
        <option>Highlight</option><option>Label</option>
      </select></label>
      <label>Left (%)<input type="number" min={0} max={100-markWidth} value={left} onChange={e => setLeft(e.target.value)}/></label>
      <label>Top (%)<input type="number" min={0} max={100-markHeight} value={top} onChange={e => setTop(e.target.value)}/></label>
    </div>
    {kind === 'Label' && <label className="edit-label">Label text<input maxLength={80} value={text} onChange={e => setText(e.target.value)} /></label>}
    <p>Click the page or enter a position, then choose Add mark. Highlights leave the underlying text readable.</p>
    <PageCanvas pdf={state.pdf} page={current} zoom="fit" overlay={overlay}/>
    <button type="button" className="basic-button" disabled={!valid || marks.length >= 100 || (kind === 'Label' && !draft.text)}
      onClick={() => change(JSON.stringify([...marks, draft]))}>Add mark</button>
    {marks.length > 0 && <ol className="mark-list">{marks.map((mark,i) => <li key={i}>
      <span>Page {mark.page} · {mark.kind}{mark.kind === 'Label' && ' · ' + mark.text} ({mark.left}%, {mark.top}%)</span>
      <button type="button" className="basic-button" aria-label={'Remove mark ' + (i+1)}
        onClick={() => change(JSON.stringify(marks.filter((_,index) => index !== i)))}>Remove</button>
    </li>)}</ol>}
  </section>
}
