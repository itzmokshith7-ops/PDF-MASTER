import { useState } from 'react'
import { tools } from '../tools/registry'
import type { Tool } from '../tools/types'

export function AiSetup({tool, change}: {tool:Tool; change:(tool:Tool)=>void}) {
  const [message,setMessage] = useState('')
  async function check() {
    setMessage('Checking local models…')
    try {
      const response = await fetch('/api/v1/ai/status', {signal:AbortSignal.timeout(6000)})
      if (!response.ok) throw new Error()
      const {online,models} = await response.json()
      const missing = Object.entries(models).filter(([,ready])=>!ready).map(([name])=>name)
      setMessage(!online ? 'Start Ollama on this PC.' : missing.length ? 'Pull missing models: ' + missing.join(', ') : 'Both local models are ready.')
    } catch { setMessage('Start the local FastAPI server, then check again.') }
  }
  return <div className="ai-setup">
    <div className="setting"><label htmlFor="ai-mode">AI Workspace mode</label><select id="ai-mode" value={tool.id}
      onChange={e=>change(tools.find(t=>t.id===e.target.value)!)}>{tools.filter(t=>t.category==='ai').map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
    <p>When you run AI, selected page text goes to FastAPI and Ollama on this PC. The PDF stays in your browser.</p>
    <button type="button" className="basic-button" onClick={check}>Check local models</button>
    {message && <p role="status">{message}</p>}
  </div>
}
