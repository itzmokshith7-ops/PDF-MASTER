import {degrees,rgb} from 'pdf-lib'
import {ocrSession} from '../ocr/session'
import {readPdf,outputPdf} from './engines/documents'
import type {Run} from './nativeText'
import {wrap,type Space} from './textLayout'

type Color=[number,number,number]
export type ScanStyle={ink:Color,paper:Color,font:string,size:number,baseline:number,line:number,confidence:number}
const faces:Record<string,string>={
  Helvetica:'Arial','Helvetica-Bold':'bold Arial','Times-Roman':'"Times New Roman"',
  'Times-Bold':'bold "Times New Roman"','Times-Italic':'italic "Times New Roman"',Courier:'"Courier New"'
}
function distance(a:Color,b:Color){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])}
function median(colors:Color[]):Color{
  return [0,1,2].map(i=>colors.map(c=>c[i]).sort((a,b)=>a-b)[Math.floor(colors.length/2)]) as Color
}
function estimate(c:HTMLCanvasElement,x:number,y:number,w:number,h:number,text:string){
  const data=c.getContext('2d')!.getImageData(x-2,y-2,w+4,h+4).data
  const border:Color[]=[],inside:Color[]=[]
  for(let j=0;j<h+4;j++)for(let i=0;i<w+4;i++){
    const at=((w+4)*j+i)*4
    if(!data[at+3])continue
    const target=i<2||j<2||i>=w+2||j>=h+2?border:inside
    target.push([data[at],data[at+1],data[at+2]])
  }
  const paper:Color=border.length?median(border):[255,255,255]
  inside.sort((a,b)=>distance(b,paper)-distance(a,paper))
  const ink=median(inside.slice(0,Math.max(1,Math.floor(inside.length*.06))))
  const threshold=distance(ink,paper)*.48
  const sample=document.createElement('canvas')
  sample.width=Math.min(260,w);sample.height=Math.min(75,h)
  const g=sample.getContext('2d',{willReadFrequently:true})!
  let best={font:'Helvetica',size:h*1.3,score:Infinity,ascent:h}
  for(const [font,family] of Object.entries(faces)){
    const name=family.replace(/^(bold |italic )?/,s=>s+'100px ')
    g.save();g.font=name
    const m=g.measureText(text)
    const height=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent
    const width=m.actualBoundingBoxLeft+m.actualBoundingBoxRight
    if(!height||!width){g.restore();continue}
    g.clearRect(0,0,sample.width,sample.height)
    g.scale(sample.width/width,sample.height/height)
    g.fillText(text,m.actualBoundingBoxLeft,m.actualBoundingBoxAscent)
    g.restore()
    const mask=g.getImageData(0,0,sample.width,sample.height).data
    let diff=0
    for(let j=0;j<sample.height;j++)for(let i=0;i<sample.width;i++){
      const at=((Math.floor(j*h/sample.height)+2)*(w+4)+Math.floor(i*w/sample.width)+2)*4
      const dark=distance([data[at],data[at+1],data[at+2]],paper)>threshold
      if(dark!==(mask[(j*sample.width+i)*4+3]>120))diff++
    }
    const score=diff/(sample.width*sample.height)+.4*Math.abs(Math.log((w/h)/(width/height)))
    if(score<best.score)best={font,size:100*(h/height*.6+w/width*.4),score,ascent:h*m.actualBoundingBoxAscent/height}
  }
  return {paper,ink,font:best.font,size:best.size,baseline:y+best.ascent}
}

export async function scanPage(c:HTMLCanvasElement,native:Run[],signal:AbortSignal,report:(s:string)=>void){
  const worker=ocrSession(signal)
  try{
    const blob=await new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not read the page.'))))
    const {lines}=await worker.recognize(blob,false,(fraction,s)=>report(s+' · '+Math.round(fraction*100)+'%'),true)
    const runs:Run[]=[]
    let line=0
    for(const l of lines??[]){
      let last=-1
      line++
      for(const word of l.words){
        const {x0,y0,x1,y1}=word.bbox
        const w=x1-x0,h=y1-y0
        if(w<2||h<3||!word.text.trim()||w*h>1_000_000)continue
        if(last!==-1&&x0-last>h*2)line++
        last=x1
        const x=x0*100/c.width,y=y0*100/c.height
        const rect={x,y,w:w*100/c.width,h:h*100/c.height}
        if(native.some(r=>Math.min(r.x+r.w,x+rect.w)>Math.max(r.x,x)&&Math.min(r.y+r.h,y+rect.h)>Math.max(r.y,y))){line++;continue}
        const style=estimate(c,x0,y0,w,h,word.text)
        runs.push({...rect,text:word.text,index:-runs.length-1,scan:{...style,line,confidence:word.confidence}})
      }
    }
    return runs
  }finally{worker.close()}
}

export function wholeLine(run:Run,all:Run[]){
  if(!run.scan)return run
  const words=all.filter(r=>r.scan?.line===run.scan?.line).sort((a,b)=>a.x-b.x)
  const x=words[0].x,y=Math.min(...words.map(w=>w.y))
  const main=words.reduce((a,b)=>a.w>b.w?a:b)
  return {...main,x,y,w:Math.max(...words.map(w=>w.x+w.w))-x,h:Math.max(...words.map(w=>w.y+w.h))-y,text:words.map(w=>w.text).join(' ')}
}

export async function replaceScan(file:File,num:number,c:HTMLCanvasElement,run:Run,value:string,font:string,space:Space){
  const s=run.scan!
  const doc=await readPdf(file),page=doc.getPage(num-1)
  const face=await doc.embedFont(font==='Original'?s.font:font)
  const {x,y,width:w,height:h}=page.getCropBox()
  const rot=(page.getRotation().angle+360)%360
  const width=rot%180?h:w,height=rot%180?w:h
  const k=height/c.height,size=s.size*k
  function point(left:number,top:number){
    if(rot===90)return {x:x+top,y:y+left}
    if(rot===180)return {x:x+w-left,y:y+top}
    if(rot===270)return {x:x+w-top,y:y+h-left}
    return {x:x+left,y:y+h-top}
  }
  const left=run.x*width/100,top=run.y*height/100
  const color=([r,g,b]:Color)=>rgb(r/255,g/255,b/255)
  const available=(space.right-run.x)*width/100
  let lines:string[]
  try{lines=wrap(value,space,v=>face.widthOfTextAtSize(v,size)<=available+k)}
  catch(e){
    if(String(e).includes('encode'))throw Error('This scan font cannot render one or more characters. Try Western European text.')
    throw e
  }
  const pad=k
  page.drawRectangle({...point(left-pad,top+run.h*height/100+pad),rotate:degrees(rot),
    width:run.w*width/100+2*pad,height:run.h*height/100+2*pad,color:color(s.paper)})
  lines.forEach((text,i)=>page.drawText(text,{...point(left,s.baseline*k+i*space.step*height/100),
    size,font:face,color:color(s.ink),rotate:degrees(rot)}))
  return outputPdf(doc,'edited.pdf',doc.getPageCount())
}
