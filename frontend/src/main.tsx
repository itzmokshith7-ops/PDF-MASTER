import { lazy, StrictMode, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, Settings2, FileStack, Moon, Sun, Home, LayoutDashboard, Layers3, Eye, PenLine, Sparkles, Workflow, Files, Search, Zap, Menu, X } from 'lucide-react'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { ConnectionCheck } from '../modules/connection/ConnectionCheck'
import { DashboardPage } from '../modules/dashboard/DashboardPage'
import { HomePage } from '../modules/home/HomePage'
import { usePreferences } from './preferences/store'
import { AllTools } from '../modules/tools/AllTools'
import { browserOnly, toolById } from '../modules/tools/registry'
import './styles.css'
import './nova/nova.css'
import { CommandPalette } from './nova/Nova'

const Settings = lazy(() => import('../modules/settings/Settings'))
const ToolPage = lazy(() => import('../modules/tools/ToolPage'))
const PreviewPage = lazy(() => import('../modules/preview/PreviewPage'))

const titles: Record<string, string> = { '/': 'Home', '/settings': 'Settings', '/tools': 'All tools', '/dashboard': 'Dashboard', '/connection': 'Connection check', '/preview': 'PDF preview', '/editor': 'PDF editor', '/workflows': 'Workflows', '/batch': 'Batch processing', '/ai': 'AI Workspace' }

function App() {
  const { pathname } = useLocation()
  const lastPath = useRef(pathname)
  const [commandOpen,setCommandOpen] = useState(false)
  const [mobileOpen,setMobileOpen] = useState(false)
  const [motion,setMotion] = useState(()=>{try{return localStorage.getItem('pdf-master.nova-motion') !== 'off'}catch{return true}})
  useEffect(()=>{document.documentElement.dataset.motion=motion?'on':'off';try{localStorage.setItem('pdf-master.nova-motion',motion?'on':'off')}catch{}},[motion])
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setCommandOpen(v=>!v)}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[])
  const navItems=[{to:'/',label:'Home',Icon:Home},{to:'/dashboard',label:'Dashboard',Icon:LayoutDashboard},{to:'/tools',label:'All tools',Icon:Layers3},{to:'/preview',label:'PDF Preview',Icon:Eye},{to:'/editor',label:'PDF Editor',Icon:PenLine},...(!browserOnly?[{to:'/ai',label:'AI Workspace',Icon:Sparkles}]:[]),{to:'/batch',label:'Batch processing',Icon:Files},{to:'/workflows',label:'Workflows',Icon:Workflow}]
  const main = useRef<HTMLElement>(null)
  const theme = usePreferences(state => state.theme)
  const toggleTheme = usePreferences(state => state.toggleTheme)
  const saveFailed = usePreferences(state => state.saveFailed)
  useLayoutEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(()=>{setMobileOpen(false)},[pathname])
  useEffect(()=>{if(!mobileOpen)return;const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setMobileOpen(false)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[mobileOpen])
  useEffect(() => {
    document.title = (titles[pathname.replace(/\/$/, '') || '/'] ?? (pathname.startsWith('/tools/') ? toolById.get(pathname.split('/')[2])?.name : undefined) ?? 'Page not found') + ' · PDF MASTER'
    if (lastPath.current !== pathname) {
      window.scrollTo(0, 0)
      main.current?.focus({ preventScroll: true })
      lastPath.current = pathname
    }
  }, [pathname])
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <div className="nova-ambient" aria-hidden="true"><i/><i/><i/></div>
      <aside className={'nova-sidebar'+(mobileOpen?' mobile-open':'')}>
        <Link className="brand nova-brand" to="/" onClick={()=>setMobileOpen(false)} aria-label="PDF MASTER home"><span className="brand-mark"><FileStack size={24}/></span><span>PDF MASTER<small>N O V A  /  E D I T I O N</small></span></Link>
        <div className="nova-side-label">WORKSPACE</div>
        <nav aria-label="Main navigation">{navItems.map(({to,label,Icon})=><NavLink key={to} to={to} end={to==='/'} onClick={()=>setMobileOpen(false)}><Icon size={19} strokeWidth={1.7}/><span>{label}</span></NavLink>)}</nav>
        <div className="nova-side-label side-system">SYSTEM</div>
        <nav aria-label="System navigation"><NavLink to="/settings" onClick={()=>setMobileOpen(false)}><Settings2 size={19}/><span>Settings & backups</span></NavLink><NavLink to="/connection" onClick={()=>setMobileOpen(false)}><Activity size={19}/><span>Connection check</span></NavLink></nav>
        <div className="nova-sidebar-bottom"><div className="nova-side-orbit"><FileStack size={24}/></div><div><strong>NOVA ENGINE</strong><small>Milestone 13 · Local-first</small></div></div>
      </aside>
      {mobileOpen&&<button className="nova-mobile-backdrop" aria-label="Close navigation" onClick={()=>setMobileOpen(false)}/>}
      <header className="masthead nova-header"><div className="topbar">
        <button className="theme-toggle nova-menu" aria-label={mobileOpen?'Close menu':'Open menu'} aria-expanded={mobileOpen} onClick={()=>setMobileOpen(v=>!v)}>{mobileOpen?<X size={21}/>:<Menu size={21}/>}</button>
        <div className="nova-breadcrumb"><span>PDF MASTER</span><span>/</span><strong>{titles[pathname]??(pathname.startsWith('/tools/')?toolById.get(pathname.split('/')[2])?.name:'Workspace')??'Workspace'}</strong></div>
        <div className="header-end"><button className="nova-search-trigger" onClick={()=>setCommandOpen(true)} aria-label="Search tools (Control or Command K)"><Search size={17}/><span>Search anything</span><kbd>Ctrl K</kbd></button>
        <Link className="theme-toggle" to="/connection" aria-label="Connection check" title="Connection check"><Activity size={18}/></Link>
        <button className="theme-toggle nova-motion-toggle" onClick={()=>setMotion(v=>!v)} aria-label={motion?'Disable animations':'Enable animations'} aria-pressed={motion} title={motion?'Disable animations':'Enable animations'}><Zap size={18} fill={motion?'currentColor':'none'}/></button>
        <button className="theme-toggle" onClick={toggleTheme} aria-label={'Switch to '+(theme==='dark'?'light':'dark')+' theme'}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button></div>
      </div></header>
      <CommandPalette open={commandOpen} onClose={()=>setCommandOpen(false)}/>
      <main className="wrap" id="main" tabIndex={-1} ref={main}>
        {saveFailed && <p className="storage-note" role="alert">Browser storage is unavailable. Your preferences will last for this tab session.</p>}
        <div className="nova-route" key={pathname}><Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/tools" element={<AllTools />} />
          <Route path="/workflows" element={<Suspense fallback={<p role="status">Opening workflows…</p>}><ToolPage workflow /></Suspense>} />
          <Route path="/batch" element={<Suspense fallback={<p role="status">Opening batch tools…</p>}><ToolPage batch /></Suspense>} />
          <Route path="/settings" element={<Suspense fallback={<p role="status">Opening settings…</p>}><Settings /></Suspense>} />
          {!browserOnly && <Route path="/ai" element={<Suspense fallback={<p role="status">Opening AI Workspace…</p>}><ToolPage ai /></Suspense>} />}
          <Route path="/editor" element={<Suspense fallback={<p role="status">Opening editor…</p>}><ToolPage editor /></Suspense>} />
          <Route path="/tools/:id" element={<Suspense fallback={<p role="status">Opening tool…</p>}><ToolPage /></Suspense>} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/preview" element={<Suspense fallback={<p role="status" className="lead">Opening preview…</p>}><PreviewPage /></Suspense>} />
          <Route path="/connection" element={<div className="diagnostics"><h1>Connection check</h1><p className="lead">Check that your browser can reach the local PDF API.</p><ConnectionCheck /></div>} />
          <Route path="*" element={<div className="directory"><h1>Page not found</h1><Link className="text-action" to="/">Return home</Link></div>} />
        </Routes></div>
      </main>
    </>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
