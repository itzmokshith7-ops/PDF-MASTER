import {init} from '@embedpdf/pdfium'
import {PDFDocument,rgb} from 'pdf-lib'
import wasm from '@embedpdf/pdfium/pdfium.wasm?url'

import {wrap,overflow,type Space} from './textLayout'
import type {ScanStyle} from './scanText'
import {plan,pageMeasure,compatibleFace,type Paragraph,type Plan} from './paragraphLayout'
export type Run={index:number,text:string,x:number,y:number,w:number,h:number,scan?:ScanStyle,compressed?:boolean,pt?:number,ink?:number[],family?:string}
async function boot(){
  const res=await fetch(wasm)
  if(!res.ok)throw Error('Could not load the text engine.')
  const lib=await init({wasmBinary:new Uint8Array(await res.arrayBuffer())})
  lib.PDFiumExt_Init()
  return lib
}
let instance:ReturnType<typeof boot>|undefined

// Keep one read-only source and a scratch text object for the active edit.
// Measuring lines does not regenerate page contents or serialize the PDF.
export async function nativeMetrics(file:File,num:number,q:Paragraph,font:string){
  const p=await(instance??=boot())
  const data=new Uint8Array(await file.arrayBuffer())
  const m=p.pdfium as typeof p.pdfium & {
    _malloc:(n:number)=>number;_free:(ptr:number)=>void;HEAPU8:Uint8Array;HEAPF32:Float32Array
  }
  const input=m._malloc(data.length),ptr=m._malloc(65536)
  let doc=0,page=0,obj=0
  function close(){
    if(obj)p.FPDFPageObj_Destroy(obj)
    if(page)p.FPDF_ClosePage(page)
    if(doc)p.FPDF_CloseDocument(doc)
    if(ptr)m._free(ptr)
    if(input)m._free(input)
  }
  try{
    if(!ptr||!input)throw Error('Not enough memory for this page.')
    m.HEAPU8.set(data,input)
    doc=p.FPDF_LoadMemDocument(input,data.length,'')
    if(!doc||!(page=p.FPDF_LoadPage(doc,num-1)))throw Error('Cannot measure this page.')
    const original=p.FPDFPage_GetObject(page,q.main.index)
    if(!original)throw Error('This text is no longer available.')
    obj=font==='Original'?p.FPDFPageObj_CreateTextObj(doc,p.FPDFTextObj_GetFont(original),q.size):p.FPDFPageObj_NewTextObj(doc,font,q.size)
    if(!obj)throw Error('Choose a replacement font.')
    const measure=(s:string)=>{
      if(!s)return 0
      m.stringToUTF16(s,ptr,65536)
      if(!p.FPDFText_SetText(obj,ptr)||!p.FPDFPageObj_GetBounds(obj,ptr,ptr+4,ptr+8,ptr+12))
        throw Error('Choose another font for these characters.')
      return m.HEAPF32[ptr/4+2]-Math.min(0,m.HEAPF32[ptr/4])
    }
    measure(q.main.text)
    const ascent=Math.max(q.size*.65,Math.min(q.size*.86,m.HEAPF32[ptr/4+3]))
    return {measure,ascent,close}
  }catch(e){close();throw e}
}

export async function textPage(file:File,num:number,change?:{run:Run,value:string,font:string,space:Space},
  flow?:{paragraph:Paragraph,value:string,font:string}):Promise<{runs:Run[];result?:File;layout?:Plan}>{
  const replacement=flow&&flow.font!=='Original'?await (await PDFDocument.create()).embedFont(flow.font):undefined
  const p=await(instance??=boot())
  const bytes=new Uint8Array(await file.arrayBuffer())
  // The package declarations omit the Emscripten heap views exposed at runtime.
  const m=p.pdfium as typeof p.pdfium & {
    _malloc:(size:number)=>number; _free:(ptr:number)=>void
    HEAPU8:Uint8Array; HEAP32:Int32Array; HEAPU32:Uint32Array; HEAPF32:Float32Array; HEAPF64:Float64Array
  }
  const mem=(n:number)=>{
    const addr=m._malloc(n)
    if(!addr)throw Error('Not enough memory to edit this file.')
    return addr
  }
  const input=mem(bytes.length)
  let doc=0,page=0,layer=0,ptr=0,writer=0,out=0
  const runs:Run[]=[]
  let result:File|undefined
  let expected:string[]=[]
  let layout:Plan|undefined
  const addedPages:number[]=[]
  try{
    m.HEAPU8.set(bytes,input)
    doc=p.FPDF_LoadMemDocument(input,bytes.length,'')
    if(!doc||!(page=p.FPDF_LoadPage(doc,num-1)))throw Error('Cannot open this page. Unlock protected documents first.')
    ptr=mem(65536)
    function box(obj:number){
      if(!p.FPDFPageObj_GetBounds(obj,ptr,ptr+4,ptr+8,ptr+12))throw Error('Cannot locate this text.')
      const [l,b,r,t]=m.HEAPF32.slice(ptr/4,ptr/4+4)
      function point(x:number,y:number){
        p.FPDF_PageToDevice(page,0,0,10000,10000,0,x,y,ptr,ptr+4)
        return [m.HEAP32[ptr/4]/100,m.HEAP32[ptr/4+1]/100]
      }
      const [x,y]=point(l,b),[u,v]=point(r,t)
      return {x:Math.min(x,u),y:Math.min(y,v),w:Math.abs(x-u),h:Math.abs(y-v),width:r-l}
    }
    layer=p.FPDFText_LoadPage(page)
    for(let index=0;index<p.FPDFPage_CountObjects(page);index++){
      const obj=p.FPDFPage_GetObject(page,index)
      if(p.FPDFPageObj_GetType(obj)!==1||p.FPDFTextObj_GetTextRenderMode(obj)===3)continue
      const n=p.FPDFTextObj_GetText(obj,layer,0,0)
      if(!n||n>65534)continue
      p.FPDFTextObj_GetText(obj,layer,ptr,n)
      const text=m.UTF16ToString(ptr)
      if(!text.trim())continue
      const rect=box(obj)
      if(rect.w&&rect.h){
        const matrix=p.FPDFPageObj_GetMatrix(obj,ptr)?m.HEAPF32.slice(ptr/4,ptr/4+6):undefined
        const compressed=!!matrix&&Math.abs(matrix[1])<.001&&Math.abs(matrix[2])<.001&&
          matrix[0]>0&&matrix[0]<matrix[3]*.7
        const pt=matrix&&p.FPDFTextObj_GetFontSize(obj,ptr)?m.HEAPF32[ptr/4]*Math.hypot(matrix[2],matrix[3]):undefined
        const ink=p.FPDFPageObj_GetFillColor(obj,ptr,ptr+4,ptr+8,ptr+12)?Array.from(m.HEAPU32.slice(ptr/4,ptr/4+3)):undefined
        const length=p.FPDFFont_GetBaseFontName(p.FPDFTextObj_GetFont(obj),ptr,256)
        const family=length&&length<=256?new TextDecoder().decode(m.HEAPU8.slice(ptr,ptr+length-1)):''
        runs.push({index,text,...rect,compressed,pt,ink,family})
      }
    }
    p.FPDFText_ClosePage(layer);layer=0
    if(flow){
      const {paragraph:q,value,font}=flow
      const source=p.FPDFPage_GetObject(page,q.main.index)
      if(!source||!p.FPDFPageObj_GetMatrix(source,ptr))throw Error('Select a paragraph again.')
      const matrix=m.HEAPF32.slice(ptr/4,ptr/4+6)
      if(p.FPDFPage_GetRotation(page)||Math.abs(matrix[1])>.001||Math.abs(matrix[2])>.001)
        throw Error('Paragraph editing needs upright text. Rotate this page first.')
      const originalFont=p.FPDFTextObj_GetFont(source)
      const make=()=>{
        const obj=font==='Original'?p.FPDFPageObj_CreateTextObj(doc,originalFont,q.size):p.FPDFPageObj_NewTextObj(doc,font,q.size)
        if(!obj)throw Error('Cannot load this font. Choose another font.')
        return obj
      }
      const put=(obj:number,s:string)=>{
        m.stringToUTF16(s,ptr,65536)
        if(!p.FPDFText_SetText(obj,ptr)||!p.FPDFPageObj_GetBounds(obj,ptr,ptr+4,ptr+8,ptr+12))
          throw Error('This font cannot encode your text. Choose another font.')
        return m.HEAPF32.slice(ptr/4,ptr/4+4)
      }
      if(replacement){
        layout=plan(q,value,pageMeasure(q,font,s=>replacement.widthOfTextAtSize(s,q.size)),q.size*.76)
      }else{
      const probe=make()
      try{
        const ascent=Math.max(q.size*.65,Math.min(q.size*.86,put(probe,q.main.text)[3]))
        layout=plan(q,value,pageMeasure(q,font,s=>{
          if(!s)return 0
          const bounds=put(probe,s)
          return bounds[2]-Math.min(0,bounds[0])
        }),ascent)
      }finally{p.FPDFPageObj_Destroy(probe)}
      }
      // Map the visible crop origin into the original page coordinate system.
      p.FPDF_DeviceToPage(page,0,0,10000,10000,0,0,0,ptr,ptr+8)
      const ox=m.HEAPF64[ptr/8],oy=m.HEAPF64[ptr/8+1]
      const targets=[page]
      for(let i=0;i<layout.added;i++){
        const target=p.FPDFPage_New(doc,num+i,q.width,q.height)
        if(!target)throw Error('Cannot add a continuation page.')
        targets.push(target);addedPages.push(target)
      }
      // Resolve handles before modifying object order. Original downstream text
      // keeps its embedded fonts, colors, kerning and graphics state.
      const remove=q.rows.flatMap(row=>row.runs.map(r=>p.FPDFPage_GetObject(page,r.index)))
      const moves=layout.moves.flatMap(move=>move.row.runs.map(r=>({...move,obj:p.FPDFPage_GetObject(page,r.index)})))
      if(!replacement)for(const line of layout.lines){
        if(!line.text.trim())continue
        const obj=make()
        put(obj,line.text.trimEnd())
        const [r,g,b]=q.color
        p.FPDFPageObj_SetFillColor(obj,r,g,b,255)
        p.FPDFPageObj_Transform(obj,1,0,0,1,(line.page?0:ox)+line.x,(line.page?q.height:oy)-line.baseline)
        p.FPDFPage_InsertObject(targets[line.page],obj)
      }
      for(const move of moves){
        if(move.page&&!p.FPDFPage_RemoveObject(page,move.obj))throw Error('Cannot move this text to another page.')
        p.FPDFPageObj_Transform(move.obj,1,0,0,1,move.page?-ox:0,(move.page?q.height-oy:0)-move.dy)
        if(move.page)p.FPDFPage_InsertObject(targets[move.page],move.obj)
      }
      for(const obj of remove){
        if(!p.FPDFPage_RemoveObject(page,obj))throw Error('Cannot replace this paragraph.')
        p.FPDFPageObj_Destroy(obj)
      }
      for(const target of targets)if(!p.FPDFPage_GenerateContent(target))throw Error('Cannot rebuild the edited page.')
    }
    if(change){
      const {run,value,font,space}=change
      if(!runs.some(r=>r.index===run.index&&r.text===run.text))throw Error('Select the text again.')
      const original=p.FPDFPage_GetObject(page,run.index)
      const before=box(original)
      let obj=original
      if(value.trim()){
        if(value.length>16000)throw Error('Use a shorter text run.')
        if(font!=='Original'){
          if(!p.FPDFTextObj_GetFontSize(original,ptr))throw Error('Cannot read font size.')
          obj=p.FPDFPageObj_NewTextObj(doc,font,m.HEAPF32[ptr/4])
          if(!obj)throw Error('Font unavailable.')
          if(!p.FPDFPageObj_GetMatrix(original,ptr)||!p.FPDFPageObj_SetMatrix(obj,ptr))throw Error('Cannot copy the text position.')
          if(p.FPDFPageObj_GetFillColor(original,ptr,ptr+4,ptr+8,ptr+12)){
            const [r,g,b,a]=m.HEAPU32.slice(ptr/4,ptr/4+4)
            p.FPDFPageObj_SetFillColor(obj,r,g,b,a)
          }
        }
        // Earlier exports could crush a long run down to a few percent width.
        // Restore only the selected object's severely compressed horizontal axis.
        if(run.compressed&&p.FPDFPageObj_GetMatrix(obj,ptr)){
          m.HEAPF32[ptr/4]=m.HEAPF32[ptr/4+3]
          if(!p.FPDFPageObj_SetMatrix(obj,ptr))throw Error('Could not restore character spacing.')
        }
        function put(target:number,s:string){
          m.stringToUTF16(s,ptr,65536)
          if(!p.FPDFText_SetText(target,ptr))throw Error('Try Helvetica. The current font cannot encode this change.')
          const after=box(target)
          return after.x+after.w<=Math.min(100,space.right)+.04&&after.x>=Math.max(0,before.x-Math.max(.4,before.h*.25))&&after.y>=0&&after.y+after.h<=100.05
        }
        expected=wrap(value,space,s=>put(obj,s))
        if(!put(obj,expected[0]))throw Error(overflow)
        if(expected.length>1){
          if(p.FPDFPage_GetRotation(page)!==0||!p.FPDFPageObj_GetMatrix(obj,ptr))throw Error(overflow)
          const matrix=m.HEAPF32.slice(ptr/4,ptr/4+6)
          if(Math.abs(matrix[1])>.001||Math.abs(matrix[2])>.001)throw Error(overflow)
          if(!p.FPDFTextObj_GetFontSize(obj,ptr))throw Error(overflow)
          const size=m.HEAPF32[ptr/4]
          if(!p.FPDFPageObj_GetFillColor(obj,ptr,ptr+4,ptr+8,ptr+12))throw Error(overflow)
          const [r,g,b,a]=m.HEAPU32.slice(ptr/4,ptr/4+4)
          for(let i=1;i<expected.length;i++){
            const extra=p.FPDFPageObj_CreateTextObj(doc,p.FPDFTextObj_GetFont(obj),size)
            if(!extra)throw Error(overflow)
            m.HEAPF32.set(matrix,ptr/4)
            m.HEAPF32[ptr/4+5]-=i*space.step*p.FPDF_GetPageHeightF(page)/100
            if(!p.FPDFPageObj_SetMatrix(extra,ptr)||!p.FPDFPageObj_SetFillColor(extra,r,g,b,a)||!put(extra,expected[i])){
              p.FPDFPageObj_Destroy(extra);throw Error(overflow)
            }
            p.FPDFPage_InsertObject(page,extra)
          }
        }
      }
      if(!value.trim()||obj!==original){
        if(!p.FPDFPage_RemoveObject(page,original))throw Error('Cannot remove the old text.')
        p.FPDFPageObj_Destroy(original)
        if(value.trim()&&!p.FPDFPage_InsertObjectAtIndex(page,obj,run.index))throw Error('Cannot insert this text.')
      }
      if(!p.FPDFPage_GenerateContent(page))throw Error('Cannot rebuild this page.')
    }
    if(change||flow){
      writer=p.PDFiumExt_OpenFileWriter()
      if(!p.FPDF_SaveAsCopy(doc,writer,2))throw Error('Cannot save changes.')
      const n=p.PDFiumExt_GetFileWriterSize(writer)
      if(!n||n>30*1024*1024)throw Error('Edited file exceeds the 30 MiB limit.')
      out=mem(n)
      if(p.PDFiumExt_GetFileWriterData(writer,out,n)!==n)throw Error('Incomplete export.')
      result=new File([new Uint8Array(m.HEAPU8.slice(out,out+n))],'edited.pdf',{type:'application/pdf'})
    }
  }finally{
    for(const target of addedPages)p.FPDF_ClosePage(target)
    if(writer)p.PDFiumExt_CloseFileWriter(writer)
    if(layer)p.FPDFText_ClosePage(layer)
    if(page)p.FPDF_ClosePage(page)
    if(doc)p.FPDF_CloseDocument(doc)
    for(const addr of [ptr,input,out])if(addr)m._free(addr)
  }
  if(result&&change?.value.trim()){
    const check=await textPage(result,num)
    if(!expected.every(s=>check.runs.some(r=>r.text===s)))throw Error('The font could not reproduce this text. Try Helvetica or another font.')
  }
  if(result&&layout&&replacement&&flow){
    const q=flow.paragraph
    const edited=await PDFDocument.load(await result.arrayBuffer(),{updateMetadata:false})
    const face=await edited.embedFont(flow.font)
    const [r,g,b]=q.color
    for(const line of layout.lines){
      const s=line.text.trimEnd()
      if(!s)continue
      const target=edited.getPage(num-1+line.page)
      const box=target.getCropBox()
      target.drawText(s,{x:box.x+line.x,y:box.y+box.height-line.baseline,size:q.size,font:face,color:rgb(r/255,g/255,b/255)})
    }
    result=new File([new Uint8Array(await edited.save({updateFieldAppearances:false}))],'edited.pdf',{type:'application/pdf'})
  }
  if(result&&layout){
    for(let i=0;i<=layout.added;i++){
      const check=await textPage(result,num+i)
      if(layout.lines.some(l=>l.page===i&&l.text.trim()&&!check.runs.some(r=>r.text.trim()===l.text.trim()))){
        if(flow&&!replacement)return textPage(file,num,undefined,{...flow,font:compatibleFace(flow.paragraph.main.family??'Helvetica')})
        throw Error('The embedded font lacks some characters. Select a replacement font to preview the paragraph.')
      }
    }
  }
  return {runs,result,layout}
}
