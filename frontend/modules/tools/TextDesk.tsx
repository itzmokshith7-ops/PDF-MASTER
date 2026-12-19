import {useEffect,useRef,useState} from 'react'
import {usePdfDocument} from '../preview/usePdfDocument'
import {textPage,type Run} from './nativeText'
import {Link} from 'react-router-dom'

export default function TextDesk({file,close,draw}:{file:File,close:()=>void,draw:(f:File)=>void}){
  const [history,save]=useState([file])
  const current=history.at(-1)!
  const state=usePdfDocument(current)
  const pdf=state.kind==='ready'?state.pdf:null
  const [page,go]=useState(1)
  const [runs,list]=useState<Run[]>()
  const [run,pick]=useState<Run>()
  const [value,input]=useState('')
  const [font,style]=useState('Original')
  const [fit,shrink]=useState(true)
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    let active=true
    list(undefined);pick(undefined)
    if(!pdf)return
    async function render(){
      const source=await pdf!.getPage(page)
      const v=source.getViewport({scale:1})
      const viewport=source.getViewport({scale:2100/Math.max(v.width,v.height)})
      const c=document.createElement('canvas')
      c.width=viewport.width;c.height=viewport.height
      await source.render({canvas:c,viewport}).promise
      const data=await textPage(current,page)
      if(!active||!canvas.current)return
      const dest=canvas.current
      dest.width=c.width;dest.height=c.height
      dest.getContext('2d')!.drawImage(c,0,0)
      list(data.runs)
    }
    render().catch(e=>{if(active)fail(String(e))})
    return ()=>{active=false}
  },[pdf,current,page])
  async function apply(){
    if(!run)return
    wait(true);fail('')
    try{
      const {result}=await textPage(current,page,{run,value,font,fit})
      if(result){save([...history.slice(-4),result]);pick(undefined)}
    }catch(e){fail(String(e))}finally{wait(false)}
  }
  return <div className="studio-grid">
    <fieldset disabled={busy}>
      <strong>Edit existing text</strong>
      <p>Click a highlighted block and type directly on the page. Press Enter to apply, or Esc to cancel. Clear the text to delete it.</p>
      {run&&<form id="apply-text" onSubmit={e=>{e.preventDefault();apply()}} key={run.index}>
        <label>Font <select value={font} onChange={e=>style(e.target.value)}>{['Original','Helvetica','Times-Roman','Courier','Helvetica-Bold'].map(f=><option key={f}>{f}</option>)}</select></label>
        <label><input type="checkbox" checked={fit} onChange={e=>shrink(e.target.checked)}/> Fit longer text to space</label>
        <button className="export">{value.trim()?'Apply change':'Delete text'}</button>
      </form>}
      {error&&<p role="alert">{error}</p>}
      {state.kind==='error'&&<p>{state.message}</p>}
      {state.kind==='password'&&<Link to="/tools/unlock">Unlock this PDF first</Link>}
      {runs?.length===0&&<p>No editable text objects here. For scans, <Link to="/tools/ocr-pdf-text">extract text with OCR</Link>.</p>}
      <button disabled={history.length<2} onClick={()=>{save(history.slice(0,-1));fail('')}}>Undo edit</button>
      <button className="export" disabled={current===file||!!run} onClick={()=>{
        const a=document.createElement('a');a.href=URL.createObjectURL(current);a.download='edited.pdf';a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),60000)
      }}>Download edited PDF</button>
      {run&&<button onClick={()=>{pick(undefined);fail('')}}>Cancel selection</button>}
      <button onClick={()=>draw(current)}>Open in drawing tools</button>
      <button onClick={close}>Close file</button>
      <small>Text edits may invalidate digital signatures. Use Redact for sensitive content.</small>
    </fieldset>
    <div>
      <div className="studio-row">
        <button disabled={page===1||busy||!!run} onClick={()=>go(page-1)}>Previous</button>
        {page} / {pdf?.numPages??'…'}
        <button disabled={!pdf||page>=pdf.numPages||busy||!!run} onClick={()=>go(page+1)}>Next</button>
        {runs?runs.length+' text blocks':'Reading page…'}
      </div>
      <div style={{position:'relative',overflow:'hidden',visibility:runs?'visible':'hidden'}}>
        <canvas ref={canvas} style={{display:'block'}}/>
        {run&&<input key={run.index} className="inline-text" form="apply-text" disabled={busy}
          aria-label="Edit existing text" autoFocus onFocus={e=>e.target.select()}
          style={{left:Math.max(0,Math.min(run.x,65))+'%',top:Math.max(0,Math.min(run.y,90))+'%',
            width:Math.min(100-Math.max(0,Math.min(run.x,65)),Math.max(35,run.w+3))+'%',
            fontSize:Math.min(42,Math.max(16,run.h*(canvas.current?.clientHeight??0)/85))}}
          value={value} onChange={e=>input(e.target.value)}
          onKeyDown={e=>{if(e.key==='Escape'){pick(undefined);fail('')}}}/>}
        {runs?.map(r=><button className="text-hit" disabled={busy} key={r.index} title={r.text} aria-label={'Edit '+r.text}
          onClick={()=>{pick(r);input(r.text);fail('')}}
          style={{left:r.x+'%',top:r.y+'%',width:r.w+'%',height:r.h+'%',zIndex:Math.max(1,10000-Math.round(r.w*r.h))}}/>)}
      </div>
    </div>
  </div>
}
