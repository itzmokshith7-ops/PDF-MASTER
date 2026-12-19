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
const mid=(a:number[])=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]
const overlaps=(a:Row,b:Row)=>Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.32*Math.min(a.bottom-a.top,b.bottom-b.top)

export function paragraphs(runs:Run[],width:number,height:number,pixels:number){
  // Group by baseline, then split at large horizontal gaps (column gutters).
  const items=runs.map(r=>({runs:[r],left:r.x*width/100,right:(r.x+r.w)*width/100,
    top:r.y*height/100,bottom:(r.y+r.h)*height/100,text:r.text})).sort((a,b)=>a.top-b.top)
  const bands:Row[][]=[]
  for(const item of items){
    const band=bands.slice(-4).reverse().find(b=>overlaps(b[0],item))
    if(band)band.push(item)
    else bands.push([item])
  }
  const rows:Row[]=[]
  for(const band of bands){
    let row:Row|undefined
    for(const item of band.sort((a,b)=>a.left-b.left)){
      const h=Math.max(item.bottom-item.top,4)
      if(!row||item.left-row.right>h*1.55){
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
      if(b.left>seed.right&&b.left<right+h*.7&&aligned.some(a=>b.left>a.right&&overlaps(a,b)))
        right=Math.min(right,b.left-h*.7)
    }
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
      text:group.map(r=>r.text.trim()).join(' ')})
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
  const fits=(s:string)=>measure(s)<=p.right-x-.25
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
