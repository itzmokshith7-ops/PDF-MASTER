import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { ToolSettings } from '../tools/components/ToolSettings'
import { toolById } from '../tools/registry'
import { maxSteps, newStep, operations, readTemplates, validate, writeTemplates, type Step, type Template } from './model'
import './workflow.css'

interface Props { steps: Step[]; change: (steps: Step[]) => void }

export function Builder({steps,change}: Props) {
  const [templates,setTemplates] = useState<Template[]>([])
  const [name,setName] = useState('')
  const [selected,setSelected] = useState('')
  const [next,setNext] = useState('compress')
  const [notice,setNotice] = useState('')
  const unavailable = 'Saved templates are unavailable. You can still run this workflow.'
  useEffect(() => {
    function refresh() {
      try { setTemplates(readTemplates()) }
      catch { setNotice(unavailable) }
    }
    refresh()
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  function edit(updated: Step[]) {
    setNotice('')
    change(updated)
  }
  function move(i: number, target: number) {
    const updated = [...steps]
    updated.splice(target,0,updated.splice(i,1)[0])
    edit(updated)
  }
  function save() {
    const title = name.trim()
    if (!title) return setNotice('Enter a template name.')
    try { validate(steps) } catch (error) { return setNotice((error as Error).message) }
    try {
      const list = readTemplates()
      const exists = list.some(t=>t.name===title)
      if (exists && !window.confirm('Replace the saved steps for “' + title + '”?')) return
      const updated = [...list.filter(t=>t.name!==title),{name:title,steps}]
      writeTemplates(updated)
      setTemplates(updated)
      setSelected(title)
      setName(title)
      setNotice('Saved “' + title + '” in this browser.')
    } catch { setNotice(unavailable) }
  }
  function removeTemplate() {
    if (!window.confirm('Delete the saved template “' + selected + '”?')) return
    try {
      const list = readTemplates().filter(t=>t.name!==selected)
      writeTemplates(list)
      setTemplates(list)
      setSelected('')
      setName('')
      setNotice('Template deleted. The current steps are still available.')
    } catch { setNotice(unavailable) }
  }
  return <section className="workflow" aria-label="Workflow builder">
    <div className="flow-row"><h2>Workflow steps</h2><span>{steps.length} / {maxSteps}</span></div>
    {templates.length > 0 && <div className="flow-row">
      <div className="setting"><label htmlFor="saved-workflow">Saved templates</label>
        <select id="saved-workflow" value={selected} onChange={e=>setSelected(e.target.value)}>
          <option value="">Choose a template</option>
          {templates.map(t=><option key={t.name}>{t.name}</option>)}
        </select></div>
      <button type="button" className="basic-button" disabled={!selected} onClick={()=>{
        const found = templates.find(t=>t.name===selected)
        if (found) { edit(found.steps); setName(found.name) }
      }}>Load template</button>
      <button type="button" className="basic-button" disabled={!selected} onClick={removeTemplate}>Delete template</button>
    </div>}
    <ol>{steps.map((step,i)=>{
      const tool = toolById.get(step.id)!
      const number = i+1
      return <li className="flow-step" key={i} aria-label={'Step '+number}>
        <div className="flow-row"><h3>{number}. {tool.name}</h3>
          <div className="flow-actions">
            <button type="button" disabled={!i} aria-label={'Move step '+number+' up'} onClick={()=>move(i,i-1)}><ArrowUp size={17}/></button>
            <button type="button" disabled={number===steps.length} aria-label={'Move step '+number+' down'} onClick={()=>move(i,i+1)}><ArrowDown size={17}/></button>
            <button type="button" aria-label={'Remove step '+number} onClick={()=>edit(steps.filter((_,j)=>j!==i))}><Trash2 size={16}/></button>
          </div>
        </div>
        <ToolSettings prefix={'step-'+i+'-'} tool={tool} count={0} settings={step.settings}
          change={(key,value)=>edit(steps.map((s,j)=>j===i ? {...s,settings:{...s.settings,[key]:value}} : s))}/>
      </li>
    })}</ol>
    <div className="flow-row">
      <div className="setting"><label htmlFor="new-operation">Next operation</label>
        <select id="new-operation" value={next} onChange={e=>setNext(e.target.value)}>
          {operations.map(tool=><option key={tool.id} value={tool.id}>{tool.name}</option>)}
        </select></div>
      <button type="button" className="basic-button" disabled={steps.length>=maxSteps} onClick={()=>edit([...steps,newStep(next)])}><Plus size={16}/> Add step</button>
    </div>
    <div className="flow-row">
      <div className="setting"><label htmlFor="template-name">Template name</label>
        <input id="template-name" value={name} maxLength={64} onChange={e=>setName(e.target.value)}/></div>
      <button type="button" className="basic-button" onClick={save}>Save template</button>
    </div>
    <p>Saving keeps step settings, including watermark text, in this browser. PDFs stay out of templates.</p>
    {notice && <p role="status">{notice}</p>}
  </section>
}
