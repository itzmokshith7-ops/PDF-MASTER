import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {PDFDocument} from 'pdf-lib'
import {nativeMetrics,textPage} from './nativeText'
import {plan,type Paragraph,type Plan} from './paragraphLayout'
import {scanParagraph} from './paragraphScan'

export type PagePoint={x:number;y:number;sheet:number}
type Props={file:File;page:number;source:HTMLCanvasElement;paragraph:Paragraph;groups:Paragraph[];at:{x:number;y:number};cancel:()=>void;commit:(f:File,added:number,next?:PagePoint)=>void}
type Metrics={measure:(s:string)=>number;ascent:number;close:()=>void}
type Line=Plan['lines'][number]
type Cursor={start:number;end:number;head:number}

function faceName(name:string){
  const family=/times|garamond|georgia|cambria|baskerville/i.test(name)?'"Times New Roman",serif':
    /courier|mono|consolas/i.test(name)?'"Courier New",monospace':'Arial,sans-serif'
  return (/italic|oblique/i.test(name)?'italic ':'')+(/bold|black|semibold/i.test(name)?'bold ':'')+'100px '+family
}
async function getMetrics(file:File,page:number,q:Paragraph,font:string):Promise<Metrics>{
  if(!q.scan)return nativeMetrics(file,page,q,font)
  const doc=await PDFDocument.create()
  const face=await doc.embedFont(font==='Original'?q.main.scan?.font??'Helvetica':font)
  return {measure:s=>face.widthOfTextAtSize(s,q.size),ascent:q.size*.76,close:()=>{}}
}
function originalLayout(p:Paragraph):Plan{
  let start=0
  const lines=p.rows.map(r=>{
    const text=r.text.trim()
    const line={text,start,x:r.left,baseline:r.bottom,page:0}
    start+=text.length+1
    return line
  })
  return {lines,moves:[],added:0}
}
function lineAt(lines:Line[],offset:number){
  let i=lines.length-1
  while(i>0&&lines[i].start>offset)i--
  return i
}

export function ParagraphDesk({file,page,source,paragraph:p,groups,cancel,commit,at}:Props){
  const [count,include]=useState(p.rows.length)
  const [draft,type]=useState(p.text)
  const [font,choose]=useState('Original')
  const [error,fail]=useState('')
  const [saving,save]=useState(false)
  const [metrics,setMetrics]=useState<Metrics>()
  const [focused,focus]=useState(true)
  const [cursor,move]=useState<Cursor>({start:0,end:0,head:0})
  const input=useRef<HTMLTextAreaElement>(null)
  const caret=useRef<HTMLDivElement>(null)
  const sheets=useRef<HTMLDivElement>(null)
  const drag=useRef<number|null>(null)
  const initialized=useRef(false)
  const rows=useMemo(()=>[...p.rows,...p.following],[p])
  const range=useMemo(()=>({...p,rows:rows.slice(0,count),following:rows.slice(count),bottom:rows[count-1].bottom}),[p,count,rows])
  const original=range.rows.map(r=>r.text.trim()).join(' ')
  const unchanged=original===draft&&font==='Original'
  const family=faceName(font==='Original'?p.main.scan?.font??p.main.family??'Helvetica':font)
  const pen=useMemo(()=>{
    const ctx=document.createElement('canvas').getContext('2d')!
    ctx.font=family
    return (s:string)=>ctx.measureText(s).width*p.size/100
  },[family,p.size])
  useEffect(()=>{
    let active=true,resource:Metrics|undefined
    setMetrics(undefined)
    getMetrics(file,page,p,font).then(m=>{
      if(!active){m.close();return}
      resource=m
      const widths=new Map<string,number>()
      const ascent=p.scan&&p.main.scan?Math.min(p.size*.91,Math.max(.62*p.size,p.main.scan.baseline*p.height/source.height-p.main.y*p.height/100)):m.ascent
      setMetrics({close:m.close,ascent,measure:s=>{
        if(!widths.has(s)){
          if(widths.size>3500)widths.clear()
          widths.set(s,m.measure(s))
        }
        return widths.get(s)!
      }})
    }).catch(e=>{if(active)fail(String(e))})
    return ()=>{active=false;resource?.close()}
  },[file,page,p,font,source])

  // Synchronous layout stays in page coordinates. Only Apply writes a PDF.
  const live=useMemo(()=>{
    if(unchanged)return {layout:originalLayout(range),warning:''}
    try{
      return {layout:plan(range,draft,metrics?.measure??pen,metrics?.ascent??p.size*.76),warning:''}
    }catch(e){
      try{return {layout:plan(range,draft,pen,p.size*.76),warning:String(e)}}
      catch{return {layout:originalLayout(range),warning:String(e)}}
    }
  },[unchanged,range,draft,metrics,pen,p.size])
  const {layout,warning}=live
  const lines=layout.lines.length?layout.lines:[{text:'',page:0,start:0,x:p.first,baseline:p.top+p.size*.76}]
  const lineIndex=lineAt(lines,cursor.head)
  const line=lines[lineIndex]
  const widthAt=(l:Line,n:number)=>{
    const width=pen(l.text.slice(0,Math.max(0,n)))
    const row=unchanged?range.rows[lines.indexOf(l)]:undefined
    return row&&l.text?width*(row.right-row.left)/Math.max(.01,pen(l.text)):width
  }
  const caretX=Math.min(p.right,line.x+widthAt(line,cursor.head-line.start))
  const caretY=Math.max(0,line.baseline-p.size*.86)
  function position(l:Line,x:number){
    let low=0,high=l.text.length
    while(low<high){
      const mid=Math.floor((low+high)/2)
      if(l.x+(widthAt(l,mid)+widthAt(l,mid+1))/2<x)low=mid+1
      else high=mid
    }
    return l.start+low
  }
  function locate(sheet:number,x:number,y:number){
    const options=lines.filter(l=>l.page===sheet)
    if(!options.length)return sheet<line.page?0:draft.length
    const dist=(l:Line)=>Math.abs(l.baseline-p.size*.32-y)
    return position(options.reduce((a,b)=>dist(a)<dist(b)?a:b),x)
  }
  function sync(){
    const el=input.current
    if(!el)return
    const {selectionStart:start,selectionEnd:end}=el
    const head=el.selectionDirection==='backward'?start:end
    move(old=>old.start===start&&old.end===end&&old.head===head?old:{start,end,head})
  }
  function select(a:number,b=a){
    const el=input.current!
    el.focus({preventScroll:true})
    el.setSelectionRange(Math.min(a,b),Math.max(a,b),b<a?'backward':'forward')
    sync()
  }
  useLayoutEffect(()=>{
    if(initialized.current)return
    initialized.current=true
    select(locate(0,at.x,at.y))
  },[])
  useLayoutEffect(()=>{
    if(!focused||!caret.current||drag.current!==null)return
    const box=caret.current.getBoundingClientRect()
    if(box.bottom>window.innerHeight-40||box.top<140)caret.current.scrollIntoView({block:'center'})
  },[cursor.head,line.page,caretY,focused])
  function pointer(e:React.PointerEvent<HTMLCanvasElement>,sheet:number){
    const rect=e.currentTarget.getBoundingClientRect()
    return locate(sheet,(e.clientX-rect.left)*p.width/rect.width,(e.clientY-rect.top)*p.height/rect.height)
  }

  useLayoutEffect(()=>{
    const targets=sheets.current!.querySelectorAll('canvas')
    targets.forEach((c,i)=>{
      // Keep empty continuation sheets light even for long pastes.
      const hasPixels=i===0||layout.moves.some(m=>m.page===i)
      const scale=Math.min(hasPixels?1.75:1,source.width/p.width)
      const w=Math.ceil(p.width*scale),h=Math.ceil(p.height*scale)
      if(c.width!==w||c.height!==h){c.width=w;c.height=h}
      const g=c.getContext('2d')!
      g.setTransform(w/p.width,0,0,h/p.height,0,0)
      const paper='rgb('+(p.main.scan?.paper??[255,255,255]).join(',')+')'
      g.fillStyle=paper
      if(i===0){
        g.drawImage(source,0,0,p.width,p.height)
        if(!unchanged)for(const r of rows){
          g.fillStyle='rgb('+(r.runs[0].scan?.paper??[255,255,255]).join(',')+')'
          g.fillRect(r.left-1,r.top-1,r.right-r.left+2,r.bottom-r.top+2)
        }
      }else g.fillRect(0,0,p.width,p.height)
      const sx=source.width/p.width,sy=source.height/p.height
      for(const m of layout.moves){
        if(m.page!==i)continue
        const r=m.row
        const x=r.left-.65,y=r.top-.65,rw=r.right-x+.65,rh=r.bottom-y+.65
        g.drawImage(source,x*sx,y*sy,rw*sx,rh*sy,x,y+m.dy,rw,rh)
      }
      if(!unchanged){
        g.font=family.replace('100px',p.size+'px')
        g.fillStyle='rgb('+p.color.join(',')+')'
        for(const l of lines)if(l.page===i)g.fillText(l.text,l.x,l.baseline)
      }
    })
  },[layout,unchanged,rows,source,family,p])

  async function apply(download=false,next?:PagePoint){
    if(saving||warning)return
    if(unchanged){if(next)commit(file,0,next);return}
    save(true);fail('')
    try{
      const output=range.scan?await scanParagraph(file,page,source,range,draft,font):
        await textPage(file,page,undefined,{paragraph:range,value:draft,font})
      if(!output.result||!output.layout)throw Error('Unable to save this paragraph.')
      if(download){
        const a=document.createElement('a')
        a.href=URL.createObjectURL(output.result);a.download='edited.pdf';a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),60000)
      }
      commit(output.result,output.layout.added,next)
    }catch(e){fail(e instanceof Error?e.message:String(e));save(false)}
  }
  function adjust(n:number){
    const next=rows.slice(0,n).map(r=>r.text.trim()).join(' ')
    include(n);type(next)
    requestAnimationFrame(()=>{if(input.current)select(next.length)})
  }
  return <div className="paragraph-work paper-editor">
    <div className="paper-bar">
      <div className="paper-actions">
        <strong>Page {page+line.page}</strong>
        <select aria-label="Paragraph font" disabled={saving} value={font} onChange={e=>{fail('');choose(e.target.value);input.current?.focus({preventScroll:true})}}>
          <option value="Original">{p.main.scan?.font??'Original font'}</option>
          {['Helvetica','Times-Roman','Courier','Helvetica-Bold','Times-Bold','Times-Italic'].map(f=><option key={f}>{f}</option>)}
        </select>
        <span><span className="ink-dot" style={{background:'rgb('+p.color.join(',')+')'}}/> {+p.size.toFixed(1)} pt</span>
        <button aria-label="Exclude last line" disabled={saving||count===1||!unchanged} onClick={()=>adjust(count-1)}>−</button>
        <span>{count} source lines</span>
        <button aria-label="Include next line" disabled={saving||count===rows.length||!unchanged} onClick={()=>adjust(count+1)}>+</button>
        <button disabled={saving} onClick={cancel}>Cancel</button>
        <button className="export" disabled={saving||unchanged||!!warning} onClick={()=>apply()}>Apply paragraph</button>
        <button disabled={saving||unchanged||!!warning} onClick={()=>apply(true)}>Download PDF</button>
      </div>
      <small role="status">{saving?'Saving…':unchanged?'Type on the page · Drag to select · Esc to cancel':
        layout.lines.length+' lines · '+(layout.added?layout.added+' extra page'+(layout.added>1?'s':''):'Fits on this page')+' · Ctrl + Enter to apply'}
        {!unchanged&&!saving?' · Clicking another paragraph applies this edit':''}
        {p.scan?' · OCR text and estimated style':''}</small>
      {(error||warning)&&<p role="alert">{error||warning}</p>}
    </div>
    <div ref={sheets} className="paper-stack">
      {Array.from({length:layout.added+1},(_,i)=><div key={i} className="paper-sheet">
        <canvas aria-label={'Editable PDF page '+(i+page)}
          onPointerDown={e=>{
            if(saving||e.button!==0)return
            e.preventDefault()
            const rect=e.currentTarget.getBoundingClientRect()
            const x=(e.clientX-rect.left)*p.width/rect.width,y=(e.clientY-rect.top)*p.height/rect.height
            const inLine=lines.some(l=>l.page===i&&x>=p.left-1&&x<=p.right+1&&y>=l.baseline-p.size&&y<=l.baseline+.3*p.size)
            if(!inLine&&!e.shiftKey){
              const hit=groups.some(group=>group.rows.some(row=>{
                if(range.rows.includes(row))return false
                const moved=layout.moves.find(m=>m.row===row)
                const offset=moved?.dy??0
                return (moved?.page??0)===i&&x>=row.left-1&&x<=row.right+1&&y>=row.top+offset-1&&y<=row.bottom+offset+1
              }))
              if(hit){apply(false,{x,y,sheet:i});return}
            }
            const n=pointer(e,i)
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current=e.shiftKey?(cursor.head===cursor.start?cursor.end:cursor.start):n
            select(drag.current,n)
          }}
          onPointerMove={e=>{if(drag.current!==null&&e.buttons)select(drag.current,pointer(e,i))}}
          onPointerUp={()=>{drag.current=null}}
          onPointerCancel={()=>{drag.current=null}}
          onDoubleClick={()=>{
            const el=input.current!,n=el.selectionStart
            const left=draft.slice(0,n).match(/\S*$/)?.[0].length??0
            const right=draft.slice(n).match(/^\S*/)?.[0].length??0
            select(n-left,n+right)
          }}
        />
        {lines.map((l,j)=>{
          if(l.page!==i||cursor.start===cursor.end||l.start>cursor.end||l.start+l.text.length<cursor.start)return null
          const a=widthAt(l,cursor.start-l.start),b=widthAt(l,cursor.end-l.start)
          return <span className="paper-selection" key={j} style={{left:(l.x+a)*100/p.width+'%',top:(l.baseline-p.size*.85)*100/p.height+'%',width:(b-a)*100/p.width+'%',height:p.size*1.12*100/p.height+'%'}}/>
        })}
        {i===line.page&&<div ref={caret} className={'paper-caret'+(focused&&cursor.start===cursor.end?' active':'')}
          style={{left:caretX*100/p.width+'%',top:caretY*100/p.height+'%',height:p.size*1.1*100/p.height+'%'}}/>}
      </div>)}
      <textarea ref={input} aria-label="Paragraph text" className="paper-input" disabled={saving} value={draft}
        maxLength={18000} spellCheck={false} autoCapitalize="off" autoCorrect="off"
        style={{left:caretX*100/p.width+'%',top:'calc('+((line.page+caretY/p.height)/(layout.added+1)*100)+'% + '+(line.page-layout.added*caretY/p.height)*18/(layout.added+1)+'px)'}}
        onFocus={()=>focus(true)} onBlur={()=>focus(false)}
        onSelect={sync} onChange={e=>{type(e.target.value);fail('');sync()}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return
          if(e.key==='Escape'){e.preventDefault();cancel();return}
          if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();apply();return}
          if(e.ctrlKey||e.metaKey||e.altKey)return
          if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){
            e.preventDefault()
            const target=lines[lineIndex+(e.key==='ArrowUp'?-1:1)]
            const pos=e.key==='Home'?line.start:e.key==='End'?line.start+line.text.trimEnd().length:
              target?position(target,caretX):e.key==='ArrowUp'?0:draft.length
            select(e.shiftKey?(cursor.head===cursor.start?cursor.end:cursor.start):pos,pos)
          }
        }}/>
    </div>
  </div>
}
