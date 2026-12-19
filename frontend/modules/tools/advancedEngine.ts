import {PDFDocument,PDFName as N,PDFDict,PDFArray,PDFRawStream,PDFHexString,PDFTextField,PDFCheckBox,PDFDropdown,PDFRadioGroup,PDFOptionList,PDFSignature,rgb} from 'pdf-lib'
import {zipSync} from 'fflate'
import {loadLocalPdf} from '../preview/pdfEngine'
import {readPdf,outputPdf} from './engines/documents'
import type {PDFDocumentProxy} from 'pdfjs-dist'

export type Options=Record<string,string>
const fields=(doc:PDFDocument)=>doc.getForm().getFields()
function describe(doc:PDFDocument){
  return fields(doc).map(f=>({
    name:f.getName(),required:f.isRequired(),locked:f.isReadOnly(),
    type:f instanceof PDFTextField?'text':f instanceof PDFCheckBox?'checkbox':f instanceof PDFDropdown?'dropdown':
      f instanceof PDFRadioGroup?'radio':f instanceof PDFOptionList?'list':f instanceof PDFSignature?'signature':'other',
    value:f instanceof PDFTextField?f.getText()??'':f instanceof PDFCheckBox?f.isChecked():
      f instanceof PDFDropdown||f instanceof PDFOptionList?f.getSelected():f instanceof PDFRadioGroup?f.getSelected()??'':
      f instanceof PDFSignature?f.acroField.dict.has(N.of('V')):null,
    options:f instanceof PDFDropdown||f instanceof PDFRadioGroup||f instanceof PDFOptionList?f.getOptions():[]
  }))
}
export async function inspect(file:File){return describe(await readPdf(file))}
const values=(doc:PDFDocument)=>Object.fromEntries(describe(doc).map(f=>[f.name,f.value]))
const json=(data:unknown)=>JSON.stringify(data,null,2)
const blob=(name:string,data:string,type='text/plain')=>new File([data],name,{type})
const report=(data:unknown)=>blob('report.json',json(data),'application/json')
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const key=N.of
function geometry(d:PDFDocument){
  return d.getPages().map((p,i)=>({page:i+1,media:p.getMediaBox(),crop:p.getCropBox(),rotation:p.getRotation().angle,
    millimeters:[p.getWidth(),p.getHeight()].map(v=>+(v*25.4/72).toFixed(2)),orientation:p.getWidth()>p.getHeight()?'landscape':'portrait'}))
}
async function render(pdf:PDFDocumentProxy,n:number,size:number){
  const page=await pdf.getPage(n)
  const v=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:size/Math.max(v.width,v.height)})
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
  await page.render({canvas,viewport}).promise
  page.cleanup()
  return canvas
}
async function textRows(pdf:PDFDocumentProxy,n:number,gap:number){
  const page=await pdf.getPage(n)
  const runs=(await page.getTextContent()).items.flatMap(t=>'str' in t&&t.str.trim()?[{
    text:t.str,x:t.transform[4],y:t.transform[5],width:t.width,height:t.height,font:t.fontName
  }]:[])
  const rows:{y:number,end:number,cells:string[],height:number}[]=[]
  for(const r of runs.slice().sort((a,b)=>b.y-a.y)){
    let row=rows.at(-1)
    if(!row||Math.abs(row.y-r.y)>2){
      row={y:r.y,end:r.x,cells:[],height:r.height}
      rows.push(row)
    }
  }
  let i=0
  for(const r of runs.slice().sort((a,b)=>b.y-a.y)){
    while(i<rows.length-1&&Math.abs(rows[i].y-r.y)>2)i++
    const row=rows[i]
    if(!row.cells.length||r.x-row.end>=gap)row.cells.push(r.text)
    else row.cells[row.cells.length-1]+=(r.x-row.end>1?' ':'')+r.text
    row.end=r.x+r.width
  }
  const lines=rows.map(r=>r.cells.join(' '))
  return {runs,rows,lines,text:lines.join('\n')}
}
function check(ok:unknown,msg:string):asserts ok{if(!ok)throw Error(msg)}
export async function processFile(id:string,files:File[],o:Options,progress:(s:string)=>void){
  const output=async(d:PDFDocument)=>outputPdf(d,id+'.pdf',d.getPageCount())
  if(id==='text-pdf'){
    const doc=await PDFDocument.create()
    const font=await doc.embedFont('Helvetica')
    let p=doc.addPage(),y=790
    for(const line of o.content.split('\n')){
      let run=''
      for(const c of line.replaceAll('\t','    ')){
        if(font.widthOfTextAtSize(run+c,12)>490){p.drawText(run,{x:48,y,size:12,font});y-=17;run=''}
        if(y<45){p=doc.addPage();y=790}
        run+=c
      }
      p.drawText(run,{x:48,y,size:12,font});y-=17
    }
    return output(doc)
  }
  const tasks=[]
  for(const f of files){
    check(f.size<=30*1024*1024,'Each file must be under 30 MiB.')
    tasks.push(loadLocalPdf(new Uint8Array(await f.arrayBuffer())))
  }
  try{
    const [pdf,second]=await Promise.all(tasks.map(t=>t.promise))
    check(pdf.numPages<=100&&(!second||second.numPages<=100),'Split your file into 100 pages or fewer.')
    if(id==='permissions-report')return report({permissionFlags:await pdf.getPermissions(),note:'Null means no permission flags were reported.'})
    const doc=await readPdf(files[0]),pages=doc.getPages(),total=pages.length
    const ctx=doc.context
    const entries:Record<string,Uint8Array>=Object.create(null)
    const archive=()=>{
      check(Object.keys(entries).length,'No matching items found.')
      check(Object.values(entries).reduce((s,a)=>s+a.byteLength,0)<100e6,'Archive exceeds 100 MB.')
      return new File([new Uint8Array(zipSync(entries,{level:0}))],id+'.zip',{type:'application/zip'})
    }
    if(id==='page-sizes')return report(geometry(doc))
    if(id==='outline')return report(await pdf.getOutline()??[])
    if(id==='attachments'){
      for(const [i,a] of (Object.values(await pdf.getAttachments()??{}) as {filename:string,content:Uint8Array}[]).entries()){
        entries[(i+1)+'-'+a.filename.replace(/[^a-zA-Z0-9._-]/g,'_')]=a.content
      }
      return archive()
    }
    if(id==='image-list'||id==='extract-images'){
      const images=[]
      for(const [ref,item] of ctx.enumerateIndirectObjects()){
        if(!(item instanceof PDFRawStream)||item.dict.get(key('Subtype'))!==key('Image'))continue
        const get=(s:string)=>String(item.dict.get(key(s))??'')
        images.push({object:ref.objectNumber,width:get('Width'),height:get('Height'),space:get('ColorSpace'),filter:get('Filter')})
        if(get('Filter')==='/DCTDecode')entries['image-'+ref.objectNumber+'.jpg']=item.contents
      }
      return id==='image-list'?report(images):archive()
    }
    if(id==='diff-layout'||id==='diff-fields'){
      const other=await readPdf(files[1])
      const data=(d:PDFDocument)=>id==='diff-layout'?Object.fromEntries(geometry(d).map(g=>[g.page,g])):values(d)
      const a=data(doc),b=data(other)
      return report([...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>json(a[k])!==json(b[k])).map(k=>({key:k,before:a[k],after:b[k]})))
    }
    if(id==='signature-report')return report(describe(doc).filter(f=>f.type==='signature'))
    if(id==='field-report')return report(describe(doc))
    if(id==='form-data')return report(values(doc))
    const page=pages[Number(o.page||1)-1]
    check(page,'Page number is outside this document.')
    const rect={x:+o.x,y:+o.y,width:+o.width,height:+o.height}
    if(['text-field','check-field','choice-field','link-add'].includes(id)){
      check(rect.x+rect.width<=page.getWidth()&&rect.y+rect.height<=page.getHeight(),'Choose a box inside the page.')
      if(id==='link-add'){
        const url=new URL(o.url)
        check(url.protocol==='https:','Use an HTTPS address.')
        page.node.addAnnot(ctx.register(ctx.obj({Type:'Annot',Subtype:'Link',Rect:[rect.x,rect.y,rect.x+rect.width,rect.y+rect.height],
          Border:[0,0,0],A:{S:'URI',URI:PDFHexString.fromText(url.href)}})))
      }else{
        const form=doc.getForm()
        const f=id==='text-field'?form.createTextField(o.name):id==='check-field'?form.createCheckBox(o.name):form.createDropdown(o.name)
        if(f instanceof PDFDropdown)f.addOptions(o.choices.split(',').map(s=>s.trim()).filter(Boolean))
        f.addToPage(page,rect)
        form.updateFieldAppearances()
      }
      return output(doc)
    }
    if(['fill-fields','import-form','lock-fields','flatten-fields','reset-fields'].includes(id)){
      const form=doc.getForm()
      check(fields(doc).length,'No fillable fields found. Use Add fillable text field first.')
      const data=JSON.parse(o.data||'{}')
      let changes=0
      if(id==='flatten-fields')form.flatten()
      else for(const f of fields(doc)){
        if(id==='lock-fields'){f.enableReadOnly();continue}
        const reset=id==='reset-fields'
        if(!reset&&!Object.hasOwn(data,f.getName()))continue
        if(f.isReadOnly()||f instanceof PDFSignature)continue
        const v=reset?'':data[f.getName()]
        if(f instanceof PDFTextField)f.setText(String(v))
        else if(f instanceof PDFCheckBox)v===true?f.check():f.uncheck()
        else if(f instanceof PDFRadioGroup||f instanceof PDFDropdown||f instanceof PDFOptionList){
          if(!v||!v.length)f.clear()
          else if(f instanceof PDFRadioGroup)f.select(String(v))
          else f.select(v)
        }else continue
        changes++
      }
      if(id.includes('fill')||id==='import-form')check(changes,'No matching writable fields.')
      if(id!=='flatten-fields')form.updateFieldAppearances()
      return output(doc)
    }
    if(id==='metadata-edit'){
      doc.setTitle(o.title);doc.setAuthor(o.author);doc.setSubject(o.subject);doc.setKeywords(o.keywords.split(','))
      return output(doc)
    }
    if(id==='strip-meta'){
      ctx.trailerInfo.Info=undefined
      doc.catalog.delete(key('Metadata'))
      return output(doc)
    }
    if(id.startsWith('strip-')){
      if(id==='strip-files'){
        doc.catalog.lookupMaybe(key('Names'),PDFDict)?.delete(key('EmbeddedFiles'))
        doc.catalog.delete(key('AF'))
      }
      for(const p of pages){
        const anns=p.node.Annots()
        if(!anns)continue
        for(let i=anns.size()-1;i>=0;i--){
          const type=String(anns.lookup(i,PDFDict).get(key('Subtype')))
          if(id==='strip-links'?type==='/Link':id==='strip-files'?type==='/FileAttachment':
            !['/Widget','/Link','/FileAttachment'].includes(type))anns.remove(i)
        }
      }
      return output(doc)
    }
    if(id==='bookmark-add'){
      const items=o.content.trim().split('\n').map(line=>{
        const [n,...title]=line.trim().split(/\s+/)
        check(pages[+n-1]&&title.length,'Use one page number and title per line, such as 1 Introduction.')
        return ctx.obj({Title:PDFHexString.fromText(title.join(' ')),Dest:[pages[+n-1].ref,'Fit']})
      })
      const refs=items.map(d=>ctx.register(d))
      const root=ctx.register(ctx.obj({Type:'Outlines',First:refs[0],Last:refs.at(-1)!,Count:items.length}))
      items.forEach((d,i)=>{
        d.set(key('Parent'),root)
        if(i)d.set(key('Prev'),refs[i-1])
        if(refs[i+1])d.set(key('Next'),refs[i+1])
      })
      doc.catalog.set(key('Outlines'),root)
      return output(doc)
    }
    if(id==='label-pages'){
      doc.catalog.set(key('PageLabels'),ctx.obj({Nums:[0,{S:'D',P:PDFHexString.fromText(o.prefix),St:+o.start}]}))
      return output(doc)
    }
    if(['background','border','header-footer','bates','margin'].includes(id)){
      const v=parseInt(o.color?.slice(1)||'000000',16)
      const color=rgb((v>>16)/255,((v>>8)&255)/255,(v&255)/255)
      for(const [i,p] of pages.entries()){
        const {x,y,width:w,height:h}=p.getMediaBox(),a=+o.margin
        if(id==='margin'){
          p.setMediaBox(x-a,y-a,w+a*2,h+a*2);p.setCropBox(x-a,y-a,w+a*2,h+a*2)
        }else if(id==='background'){
          const ref=ctx.register(ctx.flateStream('q '+[color.red,color.green,color.blue].join(' ')+' rg '+[x,y,w,h].join(' ')+' re f Q\n'))
          p.node.normalize()
          p.node.lookup(key('Contents'),PDFArray).insert(0,ref)
        }else if(id==='border'){
          check(2*a<Math.min(w,h),'Inset is too large for this page.')
          p.drawRectangle({x:x+a,y:y+a,width:w-2*a,height:h-2*a,borderWidth:+o.stroke,borderColor:color})
        }else{
          const stamp=(s:string,pos:number)=>p.drawText(s.replaceAll('{page}',String(i+1)).replaceAll('{total}',String(total)),{x:x+20,y:y+pos,size:11,color})
          if(id==='bates')stamp(o.prefix+String(+o.start+i).padStart(+o.digits,'0'),16)
          else {stamp(o.header,h-24);stamp(o.footer,16)}
        }
      }
      return output(doc)
    }
    if(id==='pad'){
      const {width,height}=pages.at(-1)!.getSize()
      while(doc.getPageCount()%+o.count)doc.addPage([width,height])
      return output(doc)
    }
    if(id==='cut-spread'){
      const d=await PDFDocument.create()
      for(const p of pages){
        const b=p.getCropBox()
        for(const x of [b.x,b.x+b.width/2]){
          const [copy]=await d.copyPages(doc,[pages.indexOf(p)])
          copy.setCropBox(x,b.y,b.width/2,b.height);d.addPage(copy)
        }
      }
      return output(d)
    }
    const indices=pages.map((_,i)=>i)
    async function subset(list:number[]){
      check(list.length,'No pages matched your settings.')
      const d=await PDFDocument.create()
      for(const p of await d.copyPages(doc,list))d.addPage(p)
      return d
    }
    if(id==='swap'||id==='duplex'){
      let order=indices.slice()
      if(id==='swap'){
        const a=+o.page-1,b=+o.other-1
        check(pages[b]&&a!==b,'Choose two different existing pages.')
        order[a]=b;order[b]=a
      }else order=indices.map(i=>i%2?total-1-Math.floor(i/2):i/2)
      return output(await subset(order))
    }
    const groups=new Map<string,number[]>()
    const group=(name:string,i:number)=>groups.set(name,[...(groups.get(name)??[]),i])
    const results:unknown[]=[]
    const found:number[]=[]
    const hashes=new Map<string,number[]>()
    const words=new Map<string,{count:number,pages:Set<number>}>()
    const fonts=new Map<string,Set<number>>()
    const rendered=await PDFDocument.create()
    let sheet
    const lines:string[]=[]
    let part=0
    for(let i=0;i<Math.max(total,second?.numPages??0);i++){
      const n=i+1
      progress('Reading page '+n)
      if(id==='odd-even'){group(i%2?'even':'odd',i);continue}
      if(id==='chunks'){group('part-'+(1+Math.floor(i/+o.count)),i);continue}
      if(id==='by-size'){
        const {width,height}=pages[i].getSize()
        group(Math.round(width)+'x'+Math.round(height),i);continue
      }
      if(id==='links'||id==='comments'){
        for(const a of await (await pdf.getPage(n)).getAnnotations()){
          if(id==='links'&&a.url)results.push({page:n,url:a.url})
          if(id==='comments'&&a.contentsObj?.str)results.push({page:n,type:a.subtype,author:a.titleObj?.str,text:a.contentsObj.str})
        }
        continue
      }
      if(['diff-pixels','contact','colors','remove-blank','duplicates','dedupe-pages'].includes(id)){
        const size=id==='diff-pixels'?1200:id==='contact'?360:800
        const c=await render(n<=total?pdf:second,n,size)
        const g=c.getContext('2d')!
        const pixels=g.getImageData(0,0,c.width,c.height)
        const d=pixels.data
        if(id==='diff-pixels'){
          const other=n<=second.numPages&&n<=total?await render(second,n,size):null
          const w=Math.max(c.width,other?.width??0),h=Math.max(c.height,other?.height??0)
          const layer=document.createElement('canvas');layer.width=w;layer.height=h
          const l=layer.getContext('2d')!
          l.fillStyle='white';l.fillRect(0,0,w,h);l.drawImage(c,0,0)
          const old=l.getImageData(0,0,w,h)
          l.fillRect(0,0,w,h)
          if(other)l.drawImage(other,0,0)
          const next=l.getImageData(0,0,w,h).data
          for(let j=0;j<next.length;j+=4){
            const diff=!other||Math.max(...[0,1,2].map(k=>Math.abs(old.data[j+k]-next[j+k])))>+o.tolerance
            old.data[j]=diff?230:old.data[j]
            if(diff){old.data[j+1]=35;old.data[j+2]=55}
          }
          l.putImageData(old,0,0)
          rendered.addPage([w,h]).drawImage(await rendered.embedJpg(layer.toDataURL('image/jpeg',.92)),{x:0,y:0,width:w,height:h})
        }else if(id==='contact'){
          if(i%12===0)sheet=rendered.addPage([600,820])
          const k=Math.min(180/c.width,168/c.height),x=10+(i%3)*198,y=820-(Math.floor(i%12/3)+1)*202
          sheet!.drawImage(await rendered.embedJpg(c.toDataURL('image/jpeg')),{x,y:y+20,width:c.width*k,height:c.height*k})
          sheet!.drawText('Page '+n,{x,y:y+5,size:10})
        }else if(id==='duplicates'||id==='dedupe-pages'){
          const digest=await crypto.subtle.digest('SHA-256',d)
          const hash=c.width+'x'+c.height+':'+new Uint8Array(digest).join(',')
          if(!hashes.has(hash))found.push(i)
          hashes.set(hash,[...(hashes.get(hash)??[]),n])
        }else{
          let ink=0,color=0
          for(let j=0;j<d.length;j+=4){
            if(Math.min(d[j],d[j+1],d[j+2])<245)ink++
            if(Math.max(d[j],d[j+1],d[j+2])-Math.min(d[j],d[j+1],d[j+2])>12)color++
          }
          const pct=400/d.length
          if(ink*pct>+o.threshold)found.push(i)
          results.push({page:n,colorPercent:color*pct,grayPercent:(ink-color)*pct,whitePercent:100-ink*pct})
        }
        continue
      }
      const data=n<=total?await textRows(pdf,n,+o.gap||12):undefined
      if(id==='diff-text'){
        const a=data?.lines??[],b=n<=second.numPages?(await textRows(second,n,12)).lines:[]
        for(let j=0;j<Math.max(a.length,b.length);j++)if(a[j]!==b[j])results.push({page:n,line:j+1,before:a[j]??'',after:b[j]??''})
        continue
      }
      if(!data)continue
      const {text,runs,rows}=data
      const tokens=text.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]
      const lower=text.toLowerCase(),phrase=o.phrase?.toLowerCase()
      if(id==='stats')results.push({page:n,characters:text.length,words:tokens.length,readingSeconds:Math.ceil(tokens.length*.3)})
      if(id==='frequency')for(const t of tokens){
        const item=words.get(t)??{count:0,pages:new Set<number>()}
        item.count++;item.pages.add(n);words.set(t,item)
      }
      if(id==='fonts'){
        const pg=await pdf.getPage(n)
        await pg.getOperatorList()
        for(const f of new Set(runs.map(r=>r.font))){
          const name=pg.commonObjs.has(f)?pg.commonObjs.get(f)?.name??f:f
          fonts.set(name,(fonts.get(name)??new Set()).add(n))
        }
      }
      if(id==='find-text'&&phrase){
        for(let j=lower.indexOf(phrase);j!==-1;j=lower.indexOf(phrase,j+phrase.length))
          results.push({page:n,offset:j,context:text.slice(Math.max(0,j-50),j+phrase.length+50)})
      }
      if(id==='split-match'){
        if(i&&lower.includes(phrase))part++
        group('section-'+(part+1),i)
      }
      if(id==='keep-match'&&lower.includes(phrase))found.push(i)
      if(id==='coordinates')results.push({page:n,runs})
      if(id==='markdown')lines.push('## Page '+n,...rows.map(r=>(r.height>=18?'### ':'')+r.cells.join(' ')),'')
      if(id==='html-text')lines.push('<h2>Page '+n+'</h2><pre style="white-space:pre-wrap">'+escape(text)+'</pre>')
      if(id==='rtf')lines.push((i?'\\page ':'')+text.replace(/[\\{}]/g,'\\$&').replace(/[^\x00-\x7f]/g,c=>'\\u'+(c.charCodeAt(0)<<16>>16)+'?').replaceAll('\n','\\par\n'))
      if(id==='table-csv')for(const row of rows)lines.push([String(n),...row.cells].map(s=>'"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"').join(','))
    }
    if(groups.size){
      for(const [name,list] of groups)entries[name+'.pdf']=await (await subset(list)).save()
      return archive()
    }
    if(id==='rtf')return blob('document.rtf','{\\rtf1\\ansi '+lines.join('\n')+'}','application/rtf')
    if(id==='table-csv')return blob('rows.csv',lines.join('\r\n'),'text/csv')
    if(id==='markdown')return blob('document.md',lines.join('\n'),'text/markdown')
    if(id==='html-text')return blob('document.html','<!doctype html><meta charset="utf-8"><title>PDF text</title>'+lines.join('\n'),'text/html')
    if(id==='diff-pixels'||id==='contact')return output(rendered)
    if(['dedupe-pages','remove-blank','keep-match'].includes(id))return output(await subset(found))
    if(id==='duplicates')return report([...hashes.values()].filter(a=>a.length>1))
    if(id==='fonts')return report([...fonts].map(([font,set])=>({font,pages:[...set]})))
    if(id==='frequency')return report([...words].map(([word,v])=>({word,count:v.count,pages:[...v.pages]})).sort((a,b)=>b.count-a.count))
    return report(results)
  }finally{for(const t of tasks)await t.destroy()}
}
