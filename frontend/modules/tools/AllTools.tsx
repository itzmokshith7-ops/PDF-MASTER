import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Search } from 'lucide-react'
import { modules } from '../catalog/catalog'
import { ModuleIcon } from '../catalog/ModuleIcon'
import { browserOnly, tools } from './registry'
import './tools.css'

export function AllTools() {
  const [query, setQuery] = useState('')
  const [category, filter] = useState('')
  const selected = tools.filter(tool => (!category||category===tool.category)&&query.trim().toLowerCase().split(/\s+/).every(term=>[tool.name, tool.category, tool.description].join(' ').toLowerCase().includes(term)))
  return <section className="directory"><h1>All tools</h1><p className="lead">{browserOnly ? 'Files are processed in your browser.' : 'Choose a browser tool or run a local AI model on your PC.'}</p>
    <div className="directory-controls"><label className="search-box"><Search size={16}/><input type="search" aria-label="Search available tools" placeholder="Search tools" value={query} onChange={e => setQuery(e.target.value)} /></label></div>
    <div className="tool-filter"><label>Category <select value={category} onChange={e=>filter(e.target.value)}>
      <option value="">All categories</option>
      {modules.filter(m=>tools.some(t=>t.category===m.id)).map(m=><option key={m.id} value={m.id}>{m.name} ({tools.filter(t=>t.category===m.id).length})</option>)}
    </select></label><strong aria-live="polite">{selected.length} of {tools.length} tools</strong>
    {(category||query)&&<button onClick={()=>{filter('');setQuery('')}}>Clear filters</button>}</div>
    {modules.map(module => {
      const group = selected.filter(tool => tool.category === module.id)
      if (!group.length) return null
      return <section key={module.id} className="tool-group"><h2>{module.name}</h2><div className="directory-grid">
        {group.map(tool => <Link className="module-card home-card" key={tool.id} to={'/tools/' + tool.id}>
          <div className="card-bar"><ModuleIcon id={tool.category}/><ArrowUpRight size={16}/></div>
          <h3>{tool.name}</h3><p>{tool.description}</p>
        </Link>)}
      </div></section>
    })}
    {!selected.length && <p role="status">No tools match your search.</p>}
  </section>
}
