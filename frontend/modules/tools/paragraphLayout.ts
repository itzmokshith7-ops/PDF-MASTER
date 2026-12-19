import type {Run} from './nativeText'

export interface Row {
  runs:Run[]; left:number; right:number; top:number; bottom:number; text:string
}
export interface Paragraph {
  rows:Row[]; following:Row[]; left:number; right:number; top:number; bottom:number
  width:number; height:number; stop:number; step:number; first:number; size:number
  color:number[]; main:Run; text:string; scan:boolean
}
export type Shift={row:Row;page:number;dy:number}
export type Plan={lines:{text:string;page:number;x:number;baseline:number;start:number}[];moves:Shift[];added:number}
// PDFium marks discretionary hyphens at physical line breaks with U+0002.
// Preserve the word across a rewrap instead of writing a control glyph.
export function rowText(row:Row){
  return row.text.replace(/[\u0002\u00ad]/g,'').trim()
}
export function joinRows(rows:Row[]){
  return rows.map((row,i)=>rowText(row)+(i<rows.length-1&&!/[\u0002\u00ad]\s*$/.test(row.text)?' ':'')).join('')
}
const mid=(a:number[])=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]
const overlaps=(a:Row,b:Row)=>Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.32*Math.min(a.bottom-a.top,b.bottom-b.top)

export function previewFace(name:string){
  const family=/times|nimbusrom|garamond|georgia|cambria|baskerville/i.test(name)?'"Times New Roman",serif':
    /courier|mono|consolas/i.test(name)?'"Courier New",monospace':'Arial,sans-serif'
  return (/italic|ital|oblique/i.test(name)?'italic ':'')+(/bold|black|semibold|nimbusrom.*medi/i.test(name)?'bold ':'')+'100px '+family
}

// Subset Type 1 fonts often encode word gaps as TJ offsets and have no
// printable space glyph. Use the corresponding standard PDF face in that case.
export function compatibleFace(name:string){
  const style=previewFace(name)
  const serif=style.includes('Times')
  const base=serif?'Times':style.includes('Courier')?'Courier':'Helvetica'
  const suffix=(style.includes('bold')?'Bold':'')+(style.includes('italic')?serif?'Italic':'Oblique':'')
  return base+(suffix?'-'+suffix:serif?'-Roman':'')
}

// Use the wider of browser ink and PDF glyphs for both preview and export.
// Subset fonts may report zero-width spaces or missing character advances.
export function pageMeasure(p:Paragraph,font:string,pdf:(s:string)=>number){
  const ctx=document.createElement('canvas').getContext('2d')!
  const face=previewFace(font==='Original'?p.main.scan?.font??p.main.family??'Helvetica':font)
  ctx.font=face
  const cache=new Map<string,number>()
  return (s:string)=>{
    if(!cache.has(s)){
      if(cache.size>3500)cache.clear()
      const m=ctx.measureText(s)
      const ink=Math.max(m.width,m.actualBoundingBoxRight+Math.max(0,m.actualBoundingBoxLeft))*p.size/100
      cache.set(s,Math.max(ink,pdf(s)))
    }
    return cache.get(s)!
  }
}

export function paragraphs(runs:Run[],width:number,height:number,pixels:number){
  // Group by baseline, then split at large horizontal gaps (column gutters).
  const items=runs.map(r=>({runs:[r],left:r.x*width/100,right:(r.x+r.w)*width/100,
    top:r.y*height/100,bottom:(r.y+r.h)*height/100,text:r.text})).sort((a,b)=>a.top-b.top)
  const bands:Row[][]=[]
  for(const item of items){
    const band=bands.slice(-4).reverse().find(b=>{
      const a=b[0]
      if(a.runs[0].scan&&item.runs[0].scan&&a.runs[0].scan.line===item.runs[0].scan.line)return true
      return overlaps(a,item)&&Math.abs(a.top+a.bottom-item.top-item.bottom)<.83*Math.max(a.bottom-a.top,item.bottom-item.top)
    })
    if(band)band.push(item)
    else bands.push([item])
  }
  const rows:Row[]=[]
  for(const band of bands){
    let row:Row|undefined
    for(const item of band.sort((a,b)=>a.left-b.left)){
      const h=Math.max(item.bottom-item.top,4)
      // Newspaper columns often have different leading. A gap must be
      // compared with the smaller run, not the height of the other column.
      const gap=row?item.left-row.right:Infinity
      const unit=row?Math.max(.75*h,Math.min(h,row.bottom-row.top)):h
      const scanLine=item.runs[0].scan?.line
      const sameLine=scanLine!==undefined&&row?.runs.at(-1)?.scan?.line===scanLine
      const nextColumn=gap>unit*.53&&items.some(other=>other!==item&&
        Math.abs(other.left-item.left)<unit*.24&&Math.abs(other.top-item.top)<h*6&&Math.abs(other.top-item.top)>h*.6)
      if(!row||(sameLine?gap>Math.max(h,row.bottom-row.top)*1.2:gap>unit*.94||nextColumn)){
        row=item;rows.push(row);continue
      }
      const space=item.left-row.right>.14*h&&!/\s$/.test(row.text)&&!/^\s/.test(item.text)
      row.text+=(space?' ':'')+item.text
      row.runs.push(...item.runs)
      row.right=Math.max(row.right,item.right)
      row.bottom=Math.max(row.bottom,item.bottom);row.top=Math.min(row.top,item.top)
    }
  }
  const result:Paragraph[]=[]
  const used=new Set<Row>()
  const scan=runs.some(r=>r.scan)
  for(const seed of rows.sort((a,b)=>a.top-b.top)){
    if(used.has(seed))continue
    const h=seed.bottom-seed.top
    const aligned=rows.filter(r=>Math.abs(r.left-seed.left)<2.2*h&&Math.abs(r.top-seed.top)<height*.4)
    const left=Math.min(seed.left,...aligned.map(r=>r.left))
    let right=width-Math.min(width*.06,left)
    // Clamp to the next column even when this particular line ends early.
    for(const b of rows){
      if(b.left>seed.right&&b.left<right+h*.6&&aligned.some(a=>b.left>a.right&&overlaps(a,b)))
        right=Math.min(right,b.left-Math.min(h*.6,(b.left-seed.right)*.5))
    }
    // Keep the full gutter of a justified column. Repeated flush endings are
    // stronger evidence for the margin than the start of the adjacent column.
    const ends=aligned.map(a=>a.right).filter(x=>x<=right&&x>=right-2.4*h)
    const flush=ends.filter(x=>ends.filter(y=>Math.abs(x-y)<1.25).length>=3)
    if(flush.length)right=Math.max(...flush)
    right=Math.min(width,Math.max(seed.right,right))
    let stop=height
    const lane:Row[]=[]
    for(const r of rows){
      if(r===seed||r.top<seed.bottom-.2*h||r.left>=right||r.right<=left)continue
      if(r.left<left-h*.6||r.right>right+h*.5||r.top>height*.95||
        (lane.length&&overlaps(lane.at(-1)!,r))){
        stop=Math.min(stop,r.top);break
      }
      lane.push(r)
    }
    const group=[seed]
    used.add(seed)
    for(const r of lane){
      const last=group.at(-1)!
      const delta=r.top-last.top
      const size=r.bottom-r.top
      if(used.has(r)||delta<.65*h||delta>2.12*h||size<h*.55||size>1.5*h||
        Math.abs(r.left-left)>h*1.7||r.left-last.left>h*.8||
        (last.right-left<(right-left)*.70&&/[.!?][”’"']?\s*$/.test(last.text)))break
      if(group.length>1&&delta>(group[1].top-seed.top)*1.38)break
      group.push(r);used.add(r)
    }
    const main=group.flatMap(r=>r.runs).reduce((a,b)=>a.w>=b.w?a:b)
    const size=main.scan?main.scan.size*height/pixels:main.pt||h*1.28
    const leading=group.slice(1).map((r,i)=>r.top-group[i].top)
    const step=Math.max(size*1.12,leading.length?mid(leading):size*1.25)
    const end=group.at(-1)!
    const flowLeft=group.length===1?seed.left:Math.min(...group.map(r=>r.left))
    result.push({rows:group,following:lane.slice(group.length-1),left:flowLeft,right,top:seed.top,
      bottom:end.bottom,width,height,stop,step,first:seed.left,size,
      color:main.scan?.ink??main.ink??[0,0,0],main,scan,
      text:joinRows(group)})
  }
  return result
}

// Mask the text we intend to move. Ink left in the flow lane is fixed
// artwork, a rule, an unrecognized line or a table. Never move through it.
export function protectArtwork(p:Paragraph,canvas:HTMLCanvasElement):Paragraph{
  const sx=canvas.width/p.width,sy=canvas.height/p.height
  const x=Math.max(0,Math.floor(p.left*sx)),y=Math.max(0,Math.floor(p.top*sy))
  const w=Math.min(canvas.width-x,Math.ceil((p.right-p.left)*sx))
  const h=Math.min(canvas.height-y,Math.ceil((p.stop-p.top)*sy))
  if(w<=0||h<=0)return p
  const data=canvas.getContext('2d')!.getImageData(x,y,w,h).data
  const background=p.main.scan?.paper??[255,255,255]
  const rows=[...p.rows,...p.following]
  for(const r of rows){
    const a=Math.max(0,Math.floor(r.left*sx)-x-4),b=Math.min(w,Math.ceil(r.right*sx)-x+4)
    const end=Math.min(h,Math.ceil(r.bottom*sy)-y+3)
    for(let j=Math.max(0,Math.floor(r.top*sy)-y-3);j<end;j++)
      for(let i=a;i<b;i++)data[(j*w+i)*4+3]=0
  }
  let right=p.right,stop=p.stop
  const last=Math.max(...p.rows.map(r=>r.right))
  const firstY=Math.ceil(p.bottom*sy)-y
  for(let j=0;j<h;j++){
    let ink=0,start=w
    for(let i=0;i<w;i++){
      const k=4*(j*w+i)
      if(!data[k+3])continue
      if(Math.max(Math.abs(data[k]-background[0]),Math.abs(data[k+1]-background[1]),Math.abs(data[k+2]-background[2]))>70){
        start=Math.min(start,i);ink++
      }
    }
    if(ink<Math.max(5,w*.004))continue
    if(j<=firstY){
      if((x+start)/sx>last)right=Math.max(last,Math.min(right,(x+start)/sx-2))
    }else{
      stop=Math.min(stop,(j+y)/sy-1)
      break
    }
  }
  return {...p,right,stop,following:p.following.filter(r=>r.bottom<stop)}
}

// Wrap at word boundaries. A long unbroken word is split at character boundaries,
// never scaled horizontally. Geometry stays in PDF points throughout.
export function plan(p:Paragraph,text:string,measure:(s:string)=>number,ascent:number){
  if(text.length>18000)throw Error('Edit up to 18,000 characters at a time.')
  const lines:Plan['lines']=[]
  let page=0,y=p.top,x=p.first
  const margin=Math.min(p.height*.06,p.top)
  const limit=()=>page?p.height-margin:Math.min(p.stop-1,p.height-Math.min(18,margin))
  const next=()=>{
    if(++page>24)throw Error('Please split this edit into smaller paragraphs.')
    y=margin
  }
  let offset=0
  const emit=(s:string)=>{
    if(y+p.size*1.07>limit())next()
    if(y+p.size*1.07>limit())throw Error('This text is taller than a page.')
    lines.push({text:s,x,page,baseline:y+ascent,start:offset})
    offset+=s.length
    y+=p.step;x=p.left
  }
  const fits=(s:string)=>measure(s)<=p.right-x-Math.max(.6,p.size*.09)
  if(text.length)for(const para of text.split('\n')){
    let line=''
    for(const word of para.match(/\s+|\S+/gu)??[]){
      const test=line+word
      if(fits(test)||(/^\s+$/.test(word)&&word.length<3)){line=test;continue}
      if(line){emit(line);line=''}
      if(fits(word)){line=word;continue}
      for(const c of word){
        if(!fits(line+c)){
          if(!line)throw Error('This column is too narrow for the selected font.')
          emit(line);line=''
        }
        line+=c
      }
    }
    emit(line)
    offset++ // Explicit newline; soft wraps consume no extra character.
  }
  const moves:Shift[]=[]
  let previous=p.bottom
  let bottom=lines.length?y-p.step+Math.max(p.size,p.rows.at(-1)!.bottom-p.rows.at(-1)!.top):p.top
  // Retain original baseline positions if the edit still has the same line count.
  if(!page&&lines.length===p.rows.length)bottom=Math.max(bottom,p.bottom)
  for(const row of p.following){
    const gap=Math.max(0,row.top-previous)
    let target=Math.max(bottom+gap,bottom+1)
    const h=row.bottom-row.top
    if(target+h>limit()){next();target=y}
    moves.push({row,page,dy:target-row.top})
    bottom=target+h;previous=row.bottom
  }
  return {lines,moves,added:page}
}
