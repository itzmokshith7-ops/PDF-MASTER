import {lazy,Suspense} from 'react'
const TextDesk=lazy(()=>import('./TextDesk'))
import { useEffect, useRef, useState } from 'react'
import { PDFDocument, degrees } from 'pdf-lib'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { usePdfDocument } from '../preview/usePdfDocument'
import { outputPdf, readPdf } from './engines/documents'
import type { Tool } from './types'
import './studio.css'

type Point = [number, number]
type Mark = { page:number, mode:string, points:Point[], color:string, size:number, text:string, image?:HTMLImageElement }
const modes = ['Text','Replace','Pen','Highlight','Rectangle','Image','Signature','Redact']
function bounds(m:Mark) {
  const [a,b]=m.points[0], [x,y]=m.points.at(-1)!
  return [Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)] as const
}
function paint(canvas:HTMLCanvasElement, marks:Mark[], width:number) {
  const ctx=canvas.getContext('2d')!
  ctx.save()
  ctx.scale(canvas.width/width,canvas.width/width)
  for(const m of marks){
    const point=([x,y]:Point):Point=>[x*width,y*width*canvas.height/canvas.width]
    const points=m.points.map(point)
    const [x,y,w,h]=bounds({...m,points})
    const [a,b]=points[0]
    ctx.save()
    ctx.fillStyle=ctx.strokeStyle=m.color
    ctx.lineWidth=m.size/6
    ctx.lineJoin=ctx.lineCap='round'
    ctx.font=m.size+'px Arial'
    ctx.textBaseline='top'
    switch(m.mode){
      case 'Replace':
        ctx.fillStyle='white'
        ctx.fillRect(x,y,w,h)
        ctx.fillStyle=m.color
        ctx.font=Math.min(h,m.size)+'px Arial'
        ctx.fillText(m.text,x,y,w)
        break
      case 'Text': ctx.fillText(m.text,a,b); break
      case 'Image': if(m.image) ctx.drawImage(m.image,x,y,w,h); break
      case 'Highlight': ctx.globalAlpha=.35; ctx.fillRect(x,y,w,h); break
      case 'Redact': ctx.fillStyle='black'; ctx.fillRect(x,y,w,h); break
      case 'Crop': case 'Rectangle': ctx.strokeRect(x,y,w,h); break
      default:
        ctx.beginPath()
        for(const p of points) ctx.lineTo(...p)
        ctx.stroke()
    }
    ctx.restore()
  }
  ctx.restore()
}

async function raster(pdf:PDFDocumentProxy,n:number,id:string,threshold:number){
  const page=await pdf.getPage(n)
  const {width,height}=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:Math.min(2.5,2000/Math.max(width,height))})
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(viewport.width)
  canvas.height=Math.ceil(viewport.height)
  await page.render({canvas,viewport}).promise
  if(id==='gray'||id==='mono'){
    const c=canvas.getContext('2d')!
    const pixels=c.getImageData(0,0,canvas.width,canvas.height)
    const d=pixels.data
    for(let i=0;i<d.length;i+=4){
      const l=.299*d[i]+.587*d[i+1]+.114*d[i+2]
      d[i]=d[i+1]=d[i+2]=id==='gray'?l:l<threshold?0:255
    }
    c.putImageData(pixels,0,0)
  }
  return {canvas,width,height}
}

export function Studio({tool}:{tool:Tool}){
  const [file,setFile]=useState<File>()
  const [direct,toggle]=useState(tool.id==='studio')
  return <section className="directory studio">
    <h1>{tool.name}</h1><p>{direct?'Edit words or full paragraphs. Scanned pages use English OCR.':tool.description}</p>
    {!file&&tool.id==='studio'&&<div className="studio-row">
      <button aria-pressed={direct} onClick={()=>toggle(true)}>Edit existing text</button>
      <button aria-pressed={!direct} onClick={()=>toggle(false)}>Draw & annotate</button>
    </div>}
    {!file?<label className="studio-open">Choose a PDF
      <input type="file" accept="application/pdf" onChange={e=>setFile(e.target.files?.[0])}/>
      <small>Processed in this browser · Up to 100 pages</small>
    </label>:direct?<Suspense fallback={<p>Loading text editor…</p>}><TextDesk file={file} close={()=>setFile(undefined)} draw={f=>{setFile(f);toggle(false)}}/></Suspense>:<Desk id={tool.id} file={file} close={()=>setFile(undefined)}/>}
  </section>
}

function Desk({id,file,close}:{id:string,file:File,close:()=>void}){
  const state=usePdfDocument(file)
  const pdf=state.kind==='ready'?state.pdf:null
  const [page,go]=useState(1)
  const [mode,choose]=useState(({sign:'Signature',redact:'Redact',crop:'Crop'} as Record<string,string>)[id]||'Text')
  const [color,tint]=useState('#2337ae')
  const [size,scale]=useState(18)
  const [text,write]=useState('')
  const [image,place]=useState<HTMLImageElement>()
  const [marks,set]=useState<Mark[]>([])
  const [future,redo]=useState<Mark[]>([])
  const [draft,draw]=useState<Mark>()
  const [base,show]=useState<Awaited<ReturnType<typeof raster>>>()
  const [error,fail]=useState('')
  const [busy,status]=useState('')
  const [threshold,adjust]=useState(165)
  const [count,group]=useState(2)
  const [paper,format]=useState('A4')
  const [margin,inset]=useState(18)
  const canvas=useRef<HTMLCanvasElement>(null)
  const edit=['studio','sign','redact','crop'].includes(id)
  const flat=!['studio','sign'].includes(id)||marks.some(m=>m.mode==='Redact')
  useEffect(()=>{
    if(!pdf||pdf.numPages>100)return
    let active=true
    show(undefined)
    raster(pdf,page,id,threshold).then(b=>{if(active)show(b)}).catch(()=>{if(active)fail('Cannot render this page.')})
    return ()=>{active=false}
  },[pdf,page,id,threshold])
  useEffect(()=>{
    if(!base||!canvas.current)return
    const c=canvas.current
    c.width=base.canvas.width
    c.height=base.canvas.height
    c.getContext('2d')!.drawImage(base.canvas,0,0)
    const all=draft?[...marks,draft]:marks
    paint(c,id==='crop'?all.slice(-1):all.filter(m=>m.page===page),base.width)
  },[base,marks,draft,page,id])

  async function save(){
    if(!pdf)return
    fail('')
    status('Preparing…')
    try{
      const doc=flat?await PDFDocument.create():await readPdf(file)
      const booklet=id==='booklet'
      const slots=booklet?2:id==='grid'?count:1
      const length=booklet?Math.ceil(pdf.numPages/4)*4:pdf.numPages
      const order=Array.from({length},(_,i)=>i+1)
      if(booklet)for(let i=0;i<length;i+=4)order.splice(i,4,length-i/2,1+i/2,2+i/2,length-1-i/2)
      let sheet
      let budget=0
      for(const [i,n] of order.entries()){
        status('Preparing page '+(i+1)+' / '+length)
        if(slots>1&&i%slots===0)sheet=doc.addPage([842,595])
        if(n>pdf.numPages)continue
        const items=marks.filter(m=>m.page===n)
        if(!flat&&!items.length)continue
        const {canvas:c,width,height}=await raster(pdf,n,id,threshold)
        if(!flat)c.getContext('2d')!.clearRect(0,0,c.width,c.height)
        if(id!=='crop')paint(c,items,width)
        if(!flat){
          const p=doc.getPage(n-1)
          const r=(p.getRotation().angle+360)%360
          const box=p.getCropBox()
          const img=await doc.embedPng(c.toDataURL())
          p.drawImage(img,{x:box.x+([90,180].includes(r)?box.width:0),y:box.y+(r>=180?box.height:0),
            width:r%180?box.height:box.width,height:r%180?box.width:box.height,rotate:degrees(r)})
          continue
        }
        let out=c,w=width,h=height
        if(id==='crop'){
          const [x,y,b,d]=bounds(marks.at(-1)!)
          out=document.createElement('canvas')
          out.width=Math.max(1,b*c.width);out.height=Math.max(1,d*c.height)
          out.getContext('2d')!.drawImage(c,-x*c.width,-y*c.height)
          w*=b;h*=d
        }
        const data=out.toDataURL('image/jpeg',.94)
        budget+=data.length
        if(budget>42_000_000)throw Error('Output too large. Split your file first.')
        const img=await doc.embedJpg(data)
        const [pw,ph]=paper==='A3'?[842,1191]:paper==='Letter'?[612,792]:[595,842]
        const target=sheet??doc.addPage(id==='resize'?[pw,ph]:[w,h])
        const cw=target.getWidth()/(slots>1?2:1), ch=target.getHeight()/(slots===4?2:1)
        const pad=id==='resize'?margin:slots>1?9:0
        const k=Math.min((cw-pad*2)/w,(ch-pad*2)/h)
        target.drawImage(img,{width:w*k,height:h*k,x:(slots>1?i%2:0)*cw+(cw-w*k)/2,
          y:(slots===4&&i%4<2?ch:0)+(ch-h*k)/2})
      }
      const result=await outputPdf(doc,id+'-edited.pdf',Math.ceil(length/slots))
      const link=document.createElement('a')
      link.href=URL.createObjectURL(result);link.download=result.name;link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),60000)
    }catch(e){fail(e instanceof Error?e.message:'Export failed.')}finally{status('')}
  }

  function point(e:React.PointerEvent):Point{
    const r=e.currentTarget.getBoundingClientRect()
    const clamp=(v:number)=>Math.min(1,Math.max(0,v))
    return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)]
  }
  const pen=['Pen','Signature'].includes(mode)
  const words=['Text','Replace'].includes(mode)
  const message=state.kind==='error'?state.message:state.kind==='password'?'Unlock this PDF first.':
    !pdf?'Opening…':pdf.numPages>100?'Split this document into 100 pages or fewer.':''
  return <>
    <div className="studio-row"><strong>{file.name}</strong><button disabled={!!busy} onClick={close}>Close file</button></div>
    {error&&<p role="alert">{error}</p>}
    {message?<p>{message}</p>:pdf&&<div className="studio-grid">
      <fieldset disabled={!!busy}>
        {edit&&<>
          {id!=='crop'&&<div className="studio-row">{modes.map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{choose(m);tint(m==='Highlight'?'#ffe600':'#2337ae')}}>{m}</button>)}</div>}
          {words&&<input aria-label="Text to place" placeholder="Type your text" value={text} onChange={e=>write(e.target.value)}/>}
          {mode==='Image'&&<input aria-label="Insert image" type="file" accept="image/png,image/jpeg" onChange={async e=>{
            const f=e.target.files?.[0];place(undefined)
            if(!f)return
            const img=new Image();img.src=URL.createObjectURL(f)
            try{await img.decode();place(img)}catch{fail('Choose a valid image.')}finally{URL.revokeObjectURL(img.src)}
          }}/>}
          {!['Redact','Image','Crop'].includes(mode)&&<label>Color <input type="color" value={color} onChange={e=>tint(e.target.value)}/></label>}
          {(words||pen||mode==='Rectangle')&&<label>Size · {words?size:Math.round(size/6)} pt<input type="range" min="6" max="96" value={size} onChange={e=>scale(+e.target.value)}/></label>}
          <p>{pen?'Draw directly on the page.':mode==='Text'?'Click to place text.':mode==='Crop'?'Drag a box to keep the same area on every page.':mode==='Replace'?'Drag over text to cover it in white and add your replacement. The original text remains recoverable.':'Drag a box on the page.'}</p>
          <div className="studio-row"><button disabled={!marks.length} onClick={()=>{redo([...future,marks.at(-1)!]);set(marks.slice(0,-1))}}>Undo</button>
          <button disabled={!future.length} onClick={()=>{set([...marks,future.at(-1)!]);redo(future.slice(0,-1))}}>Redo</button></div>
        </>}
        {id==='mono'&&<label>Threshold · {threshold}<input type="range" min="1" max="254" value={threshold} onChange={e=>adjust(+e.target.value)}/></label>}
        {id==='grid'&&<label>Pages per sheet <select value={count} onChange={e=>group(+e.target.value)}><option>2</option><option>4</option></select></label>}
        {id==='booklet'&&<p>Print landscape, double-sided, flipping on the short edge. Blank pages complete each sheet.</p>}
        {id==='resize'&&<><label>Paper <select value={paper} onChange={e=>format(e.target.value)}><option>A4</option><option>A3</option><option>Letter</option></select></label>
          <label>Margin · {margin} pt<input type="range" min="0" max="100" value={margin} onChange={e=>inset(+e.target.value)}/></label></>}
        <p>{flat?'Exports page images. Text selection, links and interactive forms will be lost.':'Edits are overlays. Use Redact for private information.'}</p>
        <button className="export" disabled={!base||(edit&&!marks.length)} onClick={save}>{busy||'Download PDF'}</button>
      </fieldset>
      <div>
        <div className="studio-row"><button disabled={page===1} onClick={()=>go(page-1)}>Previous</button>
        Page {page} / {pdf.numPages}<button disabled={page===pdf.numPages} onClick={()=>go(page+1)}>Next</button></div>
        {base?<canvas ref={canvas} style={{touchAction:edit?'none':'auto',cursor:edit?'crosshair':'default'}}
          onPointerDown={e=>{
            if(!edit||busy||!e.isPrimary)return
            if(words&&!text.trim())return fail('Enter text first.')
            if(mode==='Image'&&!image)return fail('Choose an image first.')
            fail('')
            e.currentTarget.setPointerCapture(e.pointerId)
            draw({mode,page,size,color,text,image:mode==='Image'?image:undefined,points:[point(e)]})
          }}
          onPointerMove={e=>{if(draft&&e.isPrimary&&mode!=='Text')draw({...draft,points:[...(pen?draft.points:[draft.points[0]]),point(e)]})}}
          onPointerCancel={()=>draw(undefined)}
          onPointerUp={e=>{
            if(!draft||!e.isPrimary)return
            draw(undefined)
            const final={...draft,points:[...draft.points,point(e)]}
            const [,,w,h]=bounds(final)
            if(!pen&&mode!=='Text'&&Math.min(w,h)<.003)return fail('Drag a larger box.')
            set([...marks,final]);redo([])
          }}/>:<p>Rendering…</p>}
      </div>
    </div>}
  </>
}

