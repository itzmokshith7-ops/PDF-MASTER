import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { modules } from '../catalog/catalog'
import { ModuleIcon } from '../catalog/ModuleIcon'
import { NovaHero, NovaLaunchStrip } from '../../src/nova/Nova'
export function HomePage(){return <div className="nova-home"><div className="nova-page-top"><span>WORKSPACE / HOME</span><span className="nova-edition">NOVA / M13</span></div><NovaHero home/><NovaLaunchStrip/><section className="home-modules"><div className="section-head"><div><div className="nova-section-label">EXPLORE THE POSSIBILITIES</div><h2>Powerful by design.</h2><p>Find the perfect tool for your document.</p></div><Link className="text-action" to="/dashboard">View all {modules.length} <ArrowRight size={15}/></Link></div><div className="feature-grid">{modules.slice(0,4).map(item=><Link className="module-card home-card" key={item.id} to={'/dashboard?q='+encodeURIComponent(item.name)}><div className="card-bar"><ModuleIcon id={item.id}/><ArrowUpRight size={16}/></div><h3>{item.name}</h3><p>{item.description}</p></Link>)}</div></section></div>}
