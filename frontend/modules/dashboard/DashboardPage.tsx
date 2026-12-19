import { ArrowRight, ArrowUpRight, ChevronDown, Search, Star, X, LayoutGrid, Layers3, Zap, Workflow } from 'lucide-react'
import type { CSSProperties, PointerEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { matchesQuery, modules } from '../catalog/catalog'
import { tools } from '../tools/registry'
import { ModuleIcon } from '../catalog/ModuleIcon'
import { usePreferences } from '../../src/preferences/store'
import { NovaHero, NovaLaunchStrip } from '../../src/nova/Nova'

function spotlight(e:PointerEvent<HTMLElement>){if(e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--mx',`${e.clientX-r.left}px`);e.currentTarget.style.setProperty('--my',`${e.clientY-r.top}px`);e.currentTarget.style.setProperty('--rx',`${(0.5-(e.clientY-r.top)/r.height)*4}deg`);e.currentTarget.style.setProperty('--ry',`${((e.clientX-r.left)/r.width-0.5)*4}deg`)}
export function DashboardPage() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const savedOnly = params.get('view') === 'favorites'
  const favorites = usePreferences(state => state.favorites)
  const toggleFavorite = usePreferences(state => state.toggleFavorite)
  const visible = modules.filter(item => (!savedOnly || favorites.includes(item.id)) && matchesQuery(item, query))
  function filter(key: string, value: string, replace = false) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value); else next.delete(key)
    setParams(next, { replace, preventScrollReset: true })
  }
  return <section className="nova-dashboard directory" aria-labelledby="dash-title">
    <div className="nova-page-top"><span>WORKSPACE / OVERVIEW</span><span className="nova-edition"><span className="nova-pulse"/> NOVA / M13</span></div>
    <NovaHero/>
    <div className="nova-stats"><div><span className="stat-icon"><Zap size={20}/></span><div><strong>{tools.length}</strong><small>Available tools</small></div></div><div><span className="stat-icon"><Layers3 size={20}/></span><div><strong>{modules.length}</strong><small>Tool modules</small></div></div><div><span className="stat-icon"><Star size={20}/></span><div><strong>{favorites.length}</strong><small>Saved favorites</small></div></div><Link to="/workflows"><span className="stat-icon"><Workflow size={20}/></span><div><strong>Build</strong><small>Custom workflows</small></div><ArrowUpRight size={15}/></Link></div>
    <NovaLaunchStrip/>
    <div className="nova-module-head"><div><div className="nova-section-label"><LayoutGrid size={15}/> TOOL LIBRARY</div><h2>Make anything possible<span>.</span></h2><p>Choose a module to unlock its tools.</p></div><Link to="/tools" className="nova-secondary">All tools <ArrowRight size={15}/></Link></div>
    <div className="directory-controls"><div className="filters" role="group" aria-label="Module filter"><button aria-pressed={!savedOnly} onClick={()=>filter('view','')}>All modules <span>{modules.length}</span></button><button aria-pressed={savedOnly} onClick={()=>filter('view','favorites')}>Favorites <span>{favorites.length}</span></button></div><div className="search-box"><Search size={17}/><input type="search" aria-label="Search modules or tools" placeholder="Search modules or tools" value={query} onChange={e=>filter('q',e.target.value,true)}/>{query&&<button className="clear" aria-label="Clear search" onClick={()=>filter('q','',true)}><X size={16}/></button>}</div></div>
    <span className="sr-only" role="status">{visible.length} matching modules</span>
    {visible.length?<div className="directory-grid nova-module-grid">{visible.map((item,i)=>{
      const saved=favorites.includes(item.id), available=tools.filter(t=>t.category===item.id), planned=item.tools.filter(name=>!available.some(t=>t.name===name))
      return <article className={'module-card nova-module tone-'+item.id} key={item.id} style={{'--delay':`${Math.min(i,10)*45}ms`} as CSSProperties} onPointerMove={spotlight} onPointerLeave={e=>{e.currentTarget.style.setProperty('--rx','0deg');e.currentTarget.style.setProperty('--ry','0deg')}} aria-label={item.name}>
        <div className="card-bar"><ModuleIcon id={item.id}/><button className="star" aria-label={'Favorite '+item.name} aria-pressed={saved} title={saved?'Remove from favorites':'Add to favorites'} onClick={()=>toggleFavorite(item.id)}><Star size={19} fill={saved?'currentColor':'none'}/></button></div>
        <div className="nova-card-meta">MODULE / {String(modules.indexOf(item)+1).padStart(2,'0')} <span>{available.length?`${available.length} LIVE`:'PLANNED'}</span></div><h2>{item.name}</h2><p>{item.description}</p>
        <details className="tool-list"><summary>{available.length?'Explore tools':'Planned tools'} <ChevronDown size={16}/></summary><ul>{available.map(t=><li key={t.id}><Link to={'/tools/'+t.id}>{t.name}<ArrowUpRight size={13}/></Link></li>)}{planned.map(n=><li key={n} className="nova-planned">{n} <span>Planned</span></li>)}</ul></details>
      </article>
    })}</div>:<div className="empty-state">{query?<Search size={27}/>:<Star size={27}/>}<h2>{query?'No matching modules':'No favorites yet'}</h2><p>{query?'Try a module name or a tool such as “merge”.':'Star a module to keep it here.'}</p><button className="basic-button" onClick={()=>query?filter('q','',true):filter('view','')}>{query?'Reset search':'Browse modules'}</button></div>}
  </section>
}
