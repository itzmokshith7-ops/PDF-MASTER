import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Command, FileStack, Layers3, LockKeyhole, Search, X, Zap } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { tools, browserOnly } from '../../modules/tools/registry'
import { ModuleIcon } from '../../modules/catalog/ModuleIcon'

export function NovaOrb() {
  return <div className="nova-orb" aria-hidden="true">
    <div className="orb-grid"/><div className="orb-halo"/><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/>
    <div className="orb-dust">{Array.from({length:12},(_,i)=><i key={i} style={{left:`${(i*37+9)%94}%`,top:`${(i*23+13)%90}%`,animationDelay:`${i*-.37}s`}}/>)}</div>
    <div className="orb-stack"><div className="orb-sheet back-two"/><div className="orb-sheet back-one"/><div className="orb-sheet front"><div className="sheet-top"><FileStack size={26}/><span>01</span></div><div className="sheet-tag">PDF</div><div className="sheet-lines"><i/><i/><i/><i/></div><div className="sheet-bottom"><span>DOCUMENT SYSTEM</span><span className="sheet-signal"/></div></div></div>
    <span className="orb-chip chip-one"><Zap size={15}/> PROCESS</span><span className="orb-chip chip-two"><LockKeyhole size={15}/> LOCAL</span><span className="orb-chip chip-three"><Layers3 size={15}/> CREATE</span>
    <div className="orb-caption">NOVA ENGINE <span>✦</span> DOCUMENT CONTROL</div>
  </div>
}

export function NovaHero({home=false}:{home?:boolean}) {
  return <section className={'nova-hero'+(home?' nova-home-hero':'')} aria-labelledby={home?'home-title':'dash-title'}>
    <div className="nova-hero-copy"><div className="nova-kicker"><span className="nova-pulse"/> NOVA EDITION <span className="nova-kicker-sep"/> M13</div>
      <h1 id={home?'home-title':'dash-title'}>{home?<>Documents.<br/><span>Reimagined.</span></>:<>Your document<br/><span>command center.</span></>}</h1>
      <p>One workspace to transform, create and organize your documents. Browser-powered tools, with control in your hands.</p>
      <div className="nova-hero-actions"><Link to={home?'/dashboard':'/preview'} className="primary-action">{home?'Enter workspace':'Open a PDF'} <ArrowRight size={18}/></Link><Link to="/tools" className="nova-secondary">Explore tools <ArrowUpRight size={15}/></Link></div>
      <div className="nova-hero-foot"><LockKeyhole size={14}/> Browser processing <span/> {tools.length} available tools</div>
    </div><NovaOrb/>
  </section>
}

export function CommandPalette({open,onClose}:{open:boolean;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [index,setIndex]=useState(0)
  const navigate=useNavigate()
  const locations=[{name:'Dashboard',description:'All modules',path:'/dashboard',category:'organize'},{name:'PDF Preview',description:'Read a document',path:'/preview',category:'documents'},{name:'PDF Editor',description:'Annotate pages',path:'/editor',category:'edit'},{name:'Workflows',description:'Build reusable operations',path:'/workflows',category:'automation'},...(!browserOnly?[{name:'AI Workspace',description:'Local AI tools',path:'/ai',category:'ai'}]:[])]
  const results=[...locations,...tools.map(t=>({name:t.name,description:t.description,path:'/tools/'+t.id,category:t.category}))].filter(t=>[t.name,t.description,t.category].join(' ').toLowerCase().includes(query.trim().toLowerCase())).slice(0,12)
  useEffect(()=>{const el=dialog.current;if(!el)return;if(open){setQuery('');setIndex(0);if(!el.open)el.showModal();input.current?.focus()}else if(el.open)el.close()},[open])
  function choose(path:string){onClose();navigate(path)}
  return <dialog className="nova-command" ref={dialog} onCancel={onClose} onClick={e=>{if(e.target===dialog.current)onClose()}} aria-label="Quick command search">
    <div className="nova-command-inner"><div className="command-input"><Search size={21}/><input ref={input} value={query} onChange={e=>{setQuery(e.target.value);setIndex(0)}} placeholder="Find any tool or workspace…" aria-label="Find any tool or workspace" onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setIndex(i=>Math.max(0,Math.min(results.length-1,i+1)))}if(e.key==='ArrowUp'){e.preventDefault();setIndex(i=>Math.max(0,i-1))}if(e.key==='Enter'&&results[index]){e.preventDefault();choose(results[index].path)}}}/><button className="theme-toggle" aria-label="Close search" onClick={onClose}><X size={18}/></button></div>
    <div className="command-label">QUICK ACCESS <span>{results.length} results</span></div><div className="command-results">{results.map((r,i)=><button key={r.path} className={i===index?'selected':''} onMouseEnter={()=>setIndex(i)} onClick={()=>choose(r.path)}><ModuleIcon id={r.category}/><span><strong>{r.name}</strong><small>{r.description}</small></span><ArrowUpRight size={17}/></button>)}{!results.length&&<p>No matching tools. Try another search.</p>}</div><div className="command-footer"><span><Command size={13}/> Quick navigation</span><span>↑ ↓ select · Enter open · Esc close</span></div></div>
  </dialog>
}

export function NovaLaunchStrip(){
  const quick=['merge','compress','office-to-pdf','annotate'].map(id=>tools.find(t=>t.id===id)).filter(t=>t!==undefined)
  return <section className="nova-quick" aria-label="Quick actions"><div className="nova-section-label"><Zap size={15}/> QUICK LAUNCH <span>Go straight to work</span></div><div className="nova-quick-grid">{quick.map(t=><Link key={t.id} to={'/tools/'+t.id}><ModuleIcon id={t.category}/><span><strong>{t.name}</strong><small>Open tool</small></span><ArrowUpRight size={16}/></Link>)}<Link to="/workflows"><ModuleIcon id="automation"/><span><strong>Workflows</strong><small>Build a sequence</small></span><ArrowUpRight size={16}/></Link></div></section>
}
