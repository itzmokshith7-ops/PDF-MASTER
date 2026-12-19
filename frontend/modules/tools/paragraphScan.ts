import {PDFName,rgb} from 'pdf-lib'
import {readPdf,outputPdf} from './engines/documents'
import {plan,pageMeasure,type Paragraph,type Row} from './paragraphLayout'

// Move the original scanned pixels of untouched lines. Only the selected
// paragraph is typeset from OCR; neighboring columns never pass through OCR text.
export async function scanParagraph(file:File,num:number,c:HTMLCanvasElement,q:Paragraph,value:string,font:string){
  const doc=await readPdf(file)
  const source=doc.getPage(num-1)
  if(source.getRotation().angle%360)throw Error('Rotate this page upright before editing a scanned paragraph.')
  const {width,height}=q
  const sx=c.width/width,sy=c.height/height
  const face=await doc.embedFont(font==='Original'?q.main.scan?.font??'Helvetica':font)
  const style=q.main.scan
  const ascent=style?Math.min(q.size*.91,Math.max(.62*q.size,style.baseline/sy-q.main.y*height/100)):q.size*.76
  const layout=plan(q,value,pageMeasure(q,font,s=>face.widthOfTextAtSize(s,q.size)),ascent)
  const paper=style?.paper??[255,255,255]
  const [r,g,b]=q.color
  const sheets=[source]
  for(let i=0;i<layout.added;i++)sheets.push(doc.insertPage(num+i,[width,height]))
  function rect(row:Row){
    const x=Math.max(0,Math.floor(row.left*sx)-1),y=Math.max(0,Math.floor(row.top*sy)-1)
    return {x,y,w:Math.ceil(row.right*sx)-x+1,h:Math.ceil(row.bottom*sy)-y+1}
  }
  for(const [i,page] of sheets.entries()){
    const dest=document.createElement('canvas')
    dest.width=c.width;dest.height=c.height
    const ctx=dest.getContext('2d')!
    ctx.fillStyle='rgb('+paper.join(',')+')'
    if(i===0){
      ctx.drawImage(c,0,0)
      for(const row of [...q.rows,...q.following]){
        const {x,y,w,h}=rect(row)
        const background=row.runs.find(run=>run.scan)?.scan?.paper??paper
        ctx.fillStyle='rgb('+background.join(',')+')'
        ctx.fillRect(x,y,w,h)
      }
      // Replace the old image and stale invisible OCR layer on this page.
      page.node.delete(PDFName.of('Contents'))
      page.node.set(PDFName.of('Resources'),doc.context.obj({}))
    }else ctx.fillRect(0,0,c.width,c.height)
    for(const move of layout.moves){
      if(move.page!==i)continue
      const {x,y,w,h}=rect(move.row)
      ctx.drawImage(c,x,y,w,h,x,y+Math.round(move.dy*sy),w,h)
    }
    const box=page.getCropBox()
    const img=await doc.embedPng(dest.toDataURL('image/png'))
    page.drawImage(img,{x:box.x,y:box.y,width,height})
    for(const line of layout.lines){
      if(line.page===i&&line.text)page.drawText(line.text,{font:face,size:q.size,x:box.x+line.x,
        y:box.y+height-line.baseline,color:rgb(r/255,g/255,b/255)})
    }
    dest.width=dest.height=0
  }
  return {result:await outputPdf(doc,'edited.pdf',doc.getPageCount()),layout}
}
