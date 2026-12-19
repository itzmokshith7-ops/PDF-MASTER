import { useEffect, useRef, useState } from 'react'
import { PageCanvas } from '../preview/PageCanvas'
import { usePdfDocument } from '../preview/usePdfDocument'
import type { AiResult, Answer, Citation, SourcePage } from './source'
import '../preview/preview.css'
import './ai.css'

function Highlight({ page, citation }: {page: SourcePage; citation: Citation}) {
  const end = citation.start + citation.quote.length
  const overlay = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const frame = overlay.current?.closest('.page-frame')
    const first = overlay.current?.querySelector('polygon')
    if (!frame || !first) return
    const mark = first.getBoundingClientRect(), box = frame.getBoundingClientRect()
    if (mark.top < box.top || mark.bottom > box.bottom) frame.scrollTop += mark.top - box.top - box.height / 3
  }, [citation])
  return <svg ref={overlay} viewBox="0 0 100 100" preserveAspectRatio="none" className="ai-highlight" aria-label="Highlighted source passage">
    {page.boxes.filter(b => b.start < end && b.end > citation.start).map(b => {
      const lo = Math.max(0,(citation.start-b.start)/(b.end-b.start)), hi = Math.min(1,(end-b.start)/(b.end-b.start))
      const [a,z,y,d] = b.points
      const point = (v:number[], w:number[], t:number) => v.map((n,i) => n+(w[i]-n)*t).join(',')
      return <polygon key={b.start} points={[point(a,z,lo),point(a,z,hi),point(d,y,hi),point(d,y,lo)].join(' ')}/>
    })}
  </svg>
}
function SourceView({file,page,citation}: {file:File; page:SourcePage; citation:Citation}) {
  const doc = usePdfDocument(file)
  return <section className="ai-source" aria-label="Citation source">
    <h3>Source · page {citation.page}</h3><blockquote><mark>{citation.quote}</mark></blockquote>
    {doc.kind === 'ready' ? <PageCanvas key={page.page} pdf={doc.pdf} page={page.page} zoom="fit" overlay={<Highlight page={page} citation={citation}/>} /> :
      <p role="status">{doc.kind === 'error' ? doc.message : 'Opening source page…'}</p>}
  </section>
}
function StudyItem({item, index, show}: {item:Answer; index:number; show:() => void}) {
  const [choice,setChoice] = useState<number>()
  return <article className="ai-answer">
    {item.front && <h3>{item.front}</h3>}
    {item.choices ? <>
      <div className="ai-choices" aria-label={'Question ' + (index+1)}>{item.choices.map((label,i) =>
        <button type="button" className="basic-button" key={i} aria-pressed={choice===i} onClick={()=>setChoice(i)}>{String.fromCharCode(65+i)}. {label}</button>)}</div>
      {choice !== undefined && <p role="status">{choice===item.correct ? 'Correct.' : 'Correct answer: ' + item.choices[item.correct!] + '.'} {item.text}</p>}
    </> : item.front ? <details><summary>Reveal answer</summary><p>{item.text}</p></details> : <p>{item.text}</p>}
    <button type="button" className="text-action" onClick={show}>View source · page {item.citation.page}</button>
  </article>
}
export function CitedResults({data}: {data:AiResult}) {
  const [index,setIndex] = useState<number>()
  const citation = index === undefined ? undefined : data.items[index]?.citation
  const page = data.pages.find(p => p.page === citation?.page)
  return <><div className="ai-answers">{data.items.map((item,i)=><StudyItem key={i} item={item} index={i} show={()=>{
    setIndex(i)
    requestAnimationFrame(()=>document.querySelector('.ai-source')?.scrollIntoView({block:'nearest'}))
  }}/>)}</div>
    {citation && page && <SourceView file={data.file} page={page} citation={citation}/>}
  </>
}
