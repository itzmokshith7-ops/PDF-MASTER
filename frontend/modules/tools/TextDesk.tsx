import {useEffect,useMemo,useRef,useState} from 'react'
import {usePdfDocument} from '../preview/usePdfDocument'
import {textPage,type Run} from './nativeText'
import {Link} from 'react-router-dom'
import {room} from './textLayout'
import {scanPage,replaceScan,wholeLine} from './scanText'
import {paragraphs,protectArtwork,type Paragraph} from './paragraphLayout'
import {ParagraphDesk,type PagePoint} from './ParagraphDesk'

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
  const [scan,enableScan]=useState(false)
  const [scanned,markPage]=useState<number[]>([])
  const [progress,report]=useState('')
  const [showTargets,highlight]=useState(true)
  const [paragraphMode,switchMode]=useState(true)
  const [at,setAt]=useState({x:0,y:0})
  const [selected,select]=useState<Paragraph>()
  const nextPoint=useRef<PagePoint|undefined>(undefined)
  const undoPages=useRef(new WeakMap<File,number>())
  const [dimensions,measure]=useState({width:0,height:0})
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const canvas=useRef<HTMLCanvasElement>(null)
  const groups=useMemo(()=>paragraphMode&&runs&&canvas.current&&!progress?
    paragraphs(runs,dimensions.width,dimensions.height,canvas.current.height):[],[runs,dimensions,paragraphMode,progress])
  const space=useMemo(()=>run&&runs&&canvas.current?room(canvas.current,run,runs):undefined,[run,runs])
  const useScan=scan||scanned.includes(page)
  function openAt(point:PagePoint,items:Paragraph[]){
    const target=items.find(g=>g.rows.some(r=>point.x>=r.left-2&&point.x<=r.right+2&&point.y>=r.top-2&&point.y<=r.bottom+2))
    if(target&&canvas.current){
      setAt(point);select(protectArtwork(target,canvas.current))
    }
  }
  useEffect(()=>{
    if(nextPoint.current&&groups.length){
      openAt(nextPoint.current,groups)
      nextPoint.current=undefined
    }
  },[groups])
  useEffect(()=>{
    let active=true
    const controller=new AbortController()
    list(undefined);pick(undefined);report('');fail('')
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
      measure({width:v.width,height:v.height})
      list(data.runs)
      if(useScan||!data.runs.length){
        report('Looking for scanned words…')
        try{
          const extra=await scanPage(c,data.runs,controller.signal,s=>{if(active)report(s)})
          if(active)list([...data.runs,...extra])
        }finally{if(active)report('')}
      }
    }
    render().catch(e=>{if(active)fail(String(e))})
    return ()=>{active=false;controller.abort()}
  },[pdf,current,page,useScan])
  async function apply(){
    if(!run||!space||!canvas.current||busy)return
    wait(true);fail('')
    try{
      const result=run.scan?await replaceScan(current,page,canvas.current,run,value,font,space):
        (await textPage(current,page,{run,value,font,space})).result
      if(run.scan&&!scanned.includes(page))markPage([...scanned,page])
      if(result){undoPages.current.set(result,page);save([...history.slice(-4),result]);pick(undefined)}
    }catch(e){fail(String(e))}finally{wait(false)}
  }
  return <>
  {selected&&canvas.current&&<ParagraphDesk key={selected.main.index} file={current} page={page} source={canvas.current} paragraph={selected} groups={groups} at={at}
    cancel={()=>select(undefined)} commit={(f,added,next)=>{
      if(f===current&&next){openAt(next,groups);return}
      if(next){nextPoint.current=next;list(undefined);go(page+next.sheet)}
      if(selected.scan)markPage([...new Set([...scanned,...Array.from({length:added+1},(_,i)=>page+i)])])
      undoPages.current.set(f,page);select(undefined);save([...history.slice(-4),f])
    }}/>}
  <div className={paragraphMode?'paper-editor paper-pick':'studio-grid'} style={selected?{display:'none'}:undefined}>
    <fieldset disabled={busy}>
      <strong>Edit existing text</strong>
      <div className="paragraph-modes">
        <button disabled={!!run} aria-pressed={!paragraphMode} onClick={()=>switchMode(false)}>Words</button>
        <button disabled={!!run} aria-pressed={paragraphMode} onClick={()=>switchMode(true)}>Paragraphs</button>
      </div>
      <p>{paragraphMode?'Click anywhere in a paragraph and start typing.':'Click text to edit it. Enter applies your change, Esc cancels. Clear the text to delete it.'}</p>
      {!run&&<label><input type="checkbox" checked={scan} onChange={e=>enableScan(e.target.checked)}/> Scan mixed pages for words</label>}
      <label><input type="checkbox" checked={showTargets} onChange={e=>highlight(e.target.checked)}/> Show editable areas</label>
      {run?.compressed&&<p>This text looks squeezed. Apply the edit to restore normal character widths.</p>}
      {progress&&<p role="status">{progress}</p>}
      {run?.scan&&<><p>Scanned word · {Math.round(run.scan.confidence)}% OCR confidence. Font, size and color are estimated.</p>
        <button onClick={()=>{const row=wholeLine(run,runs!);pick(row);input(row.text);fail('')}}>Edit whole line</button></>}
      {run&&<form id="apply-text" onSubmit={e=>{e.preventDefault();apply()}} key={run.index}>
        <label>Font <select aria-label="Font" value={font} onChange={e=>style(e.target.value)}>{['Original','Helvetica','Times-Roman','Courier','Helvetica-Bold','Times-Bold','Times-Italic'].map(f=><option key={f} value={f}>{f==='Original'&&run.scan?'Match · '+run.scan.font:f}</option>)}</select></label>
        <p>Original size · {space&&space.lines>1?'Wraps into clear space below.':'One line available.'} Letters won’t be squeezed.</p>
        <button className="export">{value.trim()?'Apply change':'Delete text'}</button>
      </form>}
      {error&&<p role="alert">{error}</p>}
      {state.kind==='error'&&<p>{state.message}</p>}
      {state.kind==='password'&&<Link to="/tools/unlock">Unlock this PDF first</Link>}
      {runs?.length===0&&!progress&&<p>No readable words found. Try a clearer English scan.</p>}
      {!!runs?.some(r=>r.scan)&&<small>Blue regions are scanned text. Edits cover image pixels with selectable text. Original images and hidden OCR may remain.</small>}
      <button disabled={history.length<2} onClick={()=>{go(undoPages.current.get(current)??1);nextPoint.current=undefined;save(history.slice(0,-1));fail('')}}>Undo edit</button>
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
        {runs?paragraphMode?groups.length+' paragraphs':runs.length+' text blocks':'Reading page…'}
      </div>
      <div className={showTargets?'':'clean-page'} style={{position:'relative',overflow:'hidden',visibility:runs?'visible':'hidden'}}>
        <canvas ref={canvas} style={{display:'block'}}/>
        {run&&<textarea key={run.index+'-'+run.text} className="inline-text" form="apply-text" disabled={busy} rows={Math.min(5,Math.max(2,Math.ceil(value.length/32)))}
          aria-label="Edit existing text" autoFocus onFocus={e=>e.target.select()}
          style={{left:Math.max(0,Math.min(run.x,30))+'%',top:Math.max(0,Math.min(run.y,70))+'%',
            width:Math.min(100-Math.max(0,Math.min(run.x,30)),Math.max(70,run.w+3))+'%',
            fontSize:Math.min(24,Math.max(16,run.h*(canvas.current?.clientHeight??0)/85))}}
          value={value} onChange={e=>{input(e.target.value.replace(/[\r\n]+/g,' '));fail('')}}
          onKeyDown={e=>{if(e.key==='Escape'){pick(undefined);fail('')}else if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();apply()}}}/>}
        {paragraphMode?groups.map((p,i)=><button className="text-hit paragraph-hit" key={i}
          aria-label={'Edit paragraph '+(i+1)+': '+p.text.slice(0,65)} title={p.text.slice(0,110)}
          onClick={e=>{
            const box=canvas.current!.getBoundingClientRect()
            setAt(e.detail?{x:(e.clientX-box.left)*p.width/box.width,y:(e.clientY-box.top)*p.height/box.height}:{x:p.first,y:p.top})
            select(protectArtwork(p,canvas.current!))
          }} style={{left:p.left/p.width*100+'%',width:(p.right-p.left)/p.width*100+'%',
            top:p.top/p.height*100+'%',height:(p.bottom-p.top)/p.height*100+'%'}}/>):
        runs?.map(r=><button className={'text-hit'+(r.scan?' scan-hit':'')} disabled={busy||!!progress} key={r.index} title={r.text} aria-label={'Edit '+r.text}
          onClick={()=>{pick(r);style('Original');input(r.text);fail('')}}
          style={{left:r.x+'%',top:r.y+'%',width:r.w+'%',height:r.h+'%',zIndex:Math.max(1,10000-Math.round(r.w*r.h))}}/>)}
      </div>
    </div>
  </div>
  </>
}
