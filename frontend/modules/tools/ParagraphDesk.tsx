import {useEffect,useMemo,useRef,useState} from 'react'
import {loadLocalPdf} from '../preview/pdfEngine'
import {textPage} from './nativeText'
import type {Paragraph} from './paragraphLayout'
import {scanParagraph} from './paragraphScan'

type Props={file:File;page:number;source:HTMLCanvasElement;paragraph:Paragraph;cancel:()=>void;commit:(f:File,added:number)=>void}
type Preview={file:File;added:number;lines:number}
export function ParagraphDesk({file,page,source,paragraph:p,cancel,commit}:Props){
  const [count,include]=useState(p.rows.length)
  const [draft,type]=useState(p.text)
  const [font,choose]=useState('Original')
  const [error,fail]=useState('')
  const [preview,show]=useState<Preview>()
  const [sheet,view]=useState(0)
  const [drawing,paint]=useState(false)
  const output=useRef<HTMLCanvasElement>(null)
  const rows=useMemo(()=>[...p.rows,...p.following],[p])
  const range=useMemo(()=>({...p,rows:rows.slice(0,count),following:rows.slice(count),bottom:rows[count-1].bottom}),[p,count,rows])
  const original=range.rows.map(r=>r.text.trim()).join(' ')
  const unchanged=original===draft&&font==='Original'
  function adjust(n:number){
    if(n>count)type(draft+' '+rows[count].text.trim())
    else type(rows.slice(0,n).map(r=>r.text.trim()).join(' '))
    include(n)
  }
  useEffect(()=>{
    let active=true
    const timer=setTimeout(async()=>{
      try{
        const {result,layout}=range.scan?await scanParagraph(file,page,source,range,draft,font):
          await textPage(file,page,undefined,{paragraph:range,value:draft,font})
        if(active&&result&&layout)show({file:result,added:layout.added,lines:layout.lines.length})
      }catch(e){if(active)fail(e instanceof Error?e.message:String(e))}
    },320)
    show(undefined);view(0);fail('')
    if(unchanged)clearTimeout(timer)
    return ()=>{active=false;clearTimeout(timer)}
  },[range,draft,font,file,page,source,unchanged])
  useEffect(()=>{
    let active=true
    let task:ReturnType<typeof loadLocalPdf>|undefined
    const canvas=output.current!
    if(!preview){
      if(unchanged){
        canvas.width=source.width;canvas.height=source.height
        const g=canvas.getContext('2d')!
        g.drawImage(source,0,0)
        g.fillStyle='rgba(83,69,210,.14)'
        for(const row of range.rows)g.fillRect(row.left/range.width*canvas.width,row.top/range.height*canvas.height,
          (row.right-row.left)/range.width*canvas.width,(row.bottom-row.top)/range.height*canvas.height)
      }
      paint(false)
      return
    }
    paint(true)
    async function render(f:File){
      const bytes=new Uint8Array(await f.arrayBuffer())
      if(!active)return
      task=loadLocalPdf(bytes)
      const pdf=await task.promise
      const src=await pdf.getPage(page+sheet)
      const viewport=src.getViewport({scale:source.width/src.getViewport({scale:1}).width})
      const buffer=document.createElement('canvas')
      buffer.width=viewport.width;buffer.height=viewport.height
      await src.render({canvas:buffer,viewport}).promise
      if(active){
        canvas.width=buffer.width;canvas.height=buffer.height
        canvas.getContext('2d')!.drawImage(buffer,0,0)
        paint(false)
      }
    }
    render(preview.file).catch(()=>{if(active){paint(false);fail('Unable to display these changes. Shorten the edit or select another font.')}})
    return ()=>{active=false;void task?.destroy()}
  },[preview,page,sheet,source,unchanged,range])
  const ready=preview&&!error&&!drawing
  return <div className="studio-grid paragraph-work">
    <fieldset>
      <strong>Edit paragraph</strong>
      <div className="paragraph-range">
        <button aria-label="Exclude last line" disabled={count===1||!unchanged} onClick={()=>adjust(count-1)}>−</button>
        <span>{count} source {count===1?'line':'lines'}</span>
        <button aria-label="Include next line" disabled={count===rows.length} onClick={()=>adjust(count+1)}>+</button>
      </div>
      <textarea aria-label="Paragraph text" autoFocus value={draft} rows={10} onChange={e=>type(e.target.value)}
        onKeyDown={e=>{if(e.key==='Escape')cancel();if(ready&&(e.ctrlKey||e.metaKey)&&e.key==='Enter')commit(preview.file,preview.added)}}/>
      <label>Typeface <select aria-label="Paragraph font" value={font} onChange={e=>choose(e.target.value)}>
        <option value="Original">{p.main.scan?.font??'Original'}</option>
        {['Helvetica','Times-Roman','Courier','Helvetica-Bold','Times-Bold','Times-Italic'].map(f=><option key={f}>{f}</option>)}
      </select></label>
      <small><span className="ink-dot" style={{background:'rgb('+p.color.join(',')+')'}}/> {+p.size.toFixed(1)} pt · {p.scan?'Estimated from scan':'Source text style'}</small>
      <p role="status">{error?'Check the edit':unchanged?'Adjust the selected lines before typing.':!ready?'Updating preview…':
        preview.lines+' lines · '+(preview.added?preview.added+' extra page'+(preview.added>1?'s':''):'Fits on this page')}</p>
      {error&&<p role="alert">{error}</p>}
      <button className="export" disabled={!ready} onClick={()=>preview&&commit(preview.file,preview.added)}>Apply paragraph</button>
      <button onClick={cancel}>Cancel</button>
      <small>Following lines move within this column. Overflow inserts pages before the next original page. {p.scan?'This page is rebuilt from the scan. Check the OCR and spacing.':'The selection uses one text style.'}</small>
    </fieldset>
    <div>
      <div className="studio-row">
        <strong>{unchanged?'Selected paragraph':'Live preview'}</strong>
        <button aria-label="Previous preview page" disabled={!sheet} onClick={()=>view(sheet-1)}>←</button>
        Page {page+sheet}
        <button aria-label="Next preview page" disabled={!preview||sheet>=preview.added} onClick={()=>view(sheet+1)}>→</button>
      </div>
      <canvas ref={output} aria-label="Paragraph preview" style={{opacity:unchanged||ready?1:.65}}/>
    </div>
  </div>
}
