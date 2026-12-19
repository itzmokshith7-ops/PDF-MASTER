import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import type {Tool} from './types'
import {inspect,processFile,type Options} from './advancedEngine'
import './studio.css'

type Control=[string,string,string,number?,number?]
const position:Control[]=[['page','Page','1',1,100],['x','Left (pt)','40',0,10000],['y','Bottom (pt)','60',0,10000],['width','Width (pt)','140',1,10000],['height','Height (pt)','24',1,10000]]
const field:Control[]=[['name','Field name','Response'],...position]
const phrase:Control[]=[['phrase','Find phrase','']]
const prefix:Control[]=[['prefix','Prefix','DOC-'],['start','First number','1',1,99999999]]
const color:Control=['color','Color','#394eab']
const controls:Record<string,Control[]>={
  'text-field':field,'choice-field':[...field,['choices','Options, comma separated','Yes,No,Maybe']],
  'check-field':field.map(c=>c[0]==='width'?['width','Width (pt)','24',1,10000]:c),
  'link-add':[['url','Website','https://example.com'],...position],
  'import-form':[['data','Field values as JSON','{}']],
  'diff-pixels':[['tolerance','Color difference threshold','24',0,255]],
  'find-text':phrase,'keep-match':phrase,'split-match':phrase,
  'table-csv':[['gap','Minimum gap between columns (pt)','12',1,200]],
  'text-pdf':[['content','Text to typeset','']],
  'metadata-edit':[['title','Title',''],['author','Author',''],['subject','Subject',''],['keywords','Keywords','']],
  'header-footer':[['header','Header','Document'],['footer','Footer','{page} of {total}'],color],
  bates:[...prefix,['digits','Minimum digits','6',1,12],color],
  background:[['color','Background','#fff4d9']],
  border:[['margin','Inset (pt)','12',0,200],['stroke','Thickness (pt)','2',1,30],color],
  margin:[['margin','Margin (pt)','36',1,500]],
  'bookmark-add':[['content','Page number and title, one per line','1 Introduction']],
  'label-pages':prefix,
  chunks:[['count','Pages per file','2',1,100]],
  'remove-blank':[['threshold','Maximum ink coverage (%)','0.05',0,50]],
  swap:[position[0],['other','Second page','2',1,100]],
  pad:[['count','Multiple of','4',2,32]]
}
const notes:Record<string,string>={
  'cut-spread':'Uses crop boxes. Hidden content remains in the PDF.',
  'strip-meta':'Clears standard references only. Unreferenced objects can remain recoverable.',
  'strip-files':'Detaches files from the catalog. This is not secure erasure.',
  'remove-blank':'Check the output for faint marks before discarding any pages.',
  'dedupe-pages':'Matches rendered images at 800 pixels. Review the result for fine differences.',
  'table-csv':'The first column contains the source page. Works best on selectable text in aligned columns.',
  'metadata-edit':'Empty entries clear existing values.',
  'text-pdf':'Uses Helvetica with Western European characters.',
  'diff-pixels':'Compares pages from the upper-left corner at a shared maximum resolution.',
  'link-add':'Coordinates start at the bottom left of the unrotated page. The link has no visible border.'
}

export default function Advanced({tool}:{tool:Tool}){
  const {id}=tool
  const params=controls[id]??[]
  const [opts,update]=useState<Options>(()=>Object.fromEntries(params.map(([k,,v])=>[k,v])))
  const [files,select]=useState<File[]>([])
  const [fields,show]=useState<Awaited<ReturnType<typeof inspect>>>([])
  const [error,fail]=useState('')
  const [progress,status]=useState('')
  const [result,set]=useState<{url:string,name:string,preview:string}>()
  useEffect(()=>()=>{if(result)URL.revokeObjectURL(result.url)},[result])
  function change(k:string,v:string){set(undefined);update({...opts,[k]:v})}
  async function run(e:React.FormEvent){
    e.preventDefault();fail('');set(undefined);status('Preparing…')
    try{
      const f=await processFile(id,files,opts,status)
      const preview=/json|text\//.test(f.type)?await f.slice(0,16000).text():''
      set({name:f.name,url:URL.createObjectURL(f),preview})
    }catch(err){fail(err instanceof Error?err.message:'Processing failed. Try an unlocked PDF.')}
    finally{status('')}
  }
  const data=JSON.parse(id==='fill-fields'?opts.data||'{}':'{}')
  return <section className="directory studio advanced">
    <Link to="/tools">← All tools</Link><h1>{tool.name}</h1><p>{tool.description}</p>
    <form onSubmit={run}><fieldset disabled={!!progress}>
      {Array.from({length:tool.inputs.maxFiles},(_,i)=><label key={i}>{i?'Second PDF':'Choose PDF'}
        <input required type="file" accept="application/pdf" onChange={async e=>{
          const f=e.target.files?.[0];set(undefined);fail('')
          const next=files.slice();if(!f){delete next[i];select(next);return}
          next[i]=f;select(next)
          if(id==='fill-fields'){
            status('Reading fields…');show([])
            try{
              const list=await inspect(f);show(list)
              change('data',JSON.stringify(Object.fromEntries(list.map(v=>[v.name,v.value]))))
              if(!list.length)fail('No interactive fields found in this PDF.')
            }catch(e){fail(String(e))}finally{status('')}
          }
        }}/>
      </label>)}
      {params.map(([k,title,v,min,max])=><label key={k}>{title}
        {k==='data'||k==='content'?<textarea required rows={7} value={opts[k]} onChange={e=>change(k,e.target.value)}/>:
          <input required={id!=='metadata-edit'&&!['header','footer','prefix'].includes(k)}
            type={min!==undefined?'number':v.startsWith('#')?'color':k==='url'?'url':'text'} min={min} max={max}
            step={k==='threshold'?.01:1} value={opts[k]} onChange={e=>change(k,e.target.value)}/>}
      </label>)}
      {fields.filter(f=>!f.locked&&!['signature','other'].includes(f.type)).map(f=>{
        const write=(v:unknown)=>change('data',JSON.stringify({...data,[f.name]:v}))
        return <label key={f.name}>{f.name}
          {f.type==='checkbox'?<input type="checkbox" checked={!!data[f.name]} onChange={e=>write(e.target.checked)}/>:
            f.options.length?<select value={String(data[f.name])} onChange={e=>write(e.target.value)}>
              <option value="">Clear selection</option>{f.options.map(o=><option key={o}>{o}</option>)}
            </select>:<input value={String(data[f.name]??'')} onChange={e=>write(e.target.value)}/>}
        </label>
      })}
      {notes[id]&&<p>{notes[id]}</p>}
      <small>Runs in your browser · 30 MiB and 100 pages per input</small>
      <button className="export">{progress||'Run tool'}</button>
    </fieldset></form>
    {error&&<p role="alert">{error}</p>}
    {result&&<div className="studio-open"><a className="basic-button" download={result.name} href={result.url}>Download {result.name}</a>
      {result.preview&&<pre>{result.preview}</pre>}</div>}
  </section>
}
