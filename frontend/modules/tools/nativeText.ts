import {init} from '@embedpdf/pdfium'
import wasm from '@embedpdf/pdfium/pdfium.wasm?url'

import {wrap,overflow,type Space} from './textLayout'
import type {ScanStyle} from './scanText'
export type Run={index:number,text:string,x:number,y:number,w:number,h:number,scan?:ScanStyle,compressed?:boolean}
async function boot(){
  const res=await fetch(wasm)
  if(!res.ok)throw Error('Could not load the text engine.')
  const lib=await init({wasmBinary:new Uint8Array(await res.arrayBuffer())})
  lib.PDFiumExt_Init()
  return lib
}
let instance:ReturnType<typeof boot>|undefined

export async function textPage(file:File,num:number,change?:{run:Run,value:string,font:string,space:Space}){
  const p=await(instance??=boot())
  const bytes=new Uint8Array(await file.arrayBuffer())
  // The package declarations omit the Emscripten heap views exposed at runtime.
  const m=p.pdfium as typeof p.pdfium & {
    _malloc:(size:number)=>number; _free:(ptr:number)=>void
    HEAPU8:Uint8Array; HEAP32:Int32Array; HEAPU32:Uint32Array; HEAPF32:Float32Array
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
        runs.push({index,text,...rect,compressed})
      }
    }
    p.FPDFText_ClosePage(layer);layer=0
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
      writer=p.PDFiumExt_OpenFileWriter()
      if(!p.FPDF_SaveAsCopy(doc,writer,2))throw Error('Cannot save changes.')
      const n=p.PDFiumExt_GetFileWriterSize(writer)
      if(!n||n>30*1024*1024)throw Error('Edited file exceeds the 30 MiB limit.')
      out=mem(n)
      if(p.PDFiumExt_GetFileWriterData(writer,out,n)!==n)throw Error('Incomplete export.')
      result=new File([new Uint8Array(m.HEAPU8.slice(out,out+n))],'edited.pdf',{type:'application/pdf'})
    }
  }finally{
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
  return {runs,result}
}
