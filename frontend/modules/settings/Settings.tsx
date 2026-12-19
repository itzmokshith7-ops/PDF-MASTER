import { useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { exportSettings, readBackup, restoreSettings } from './backup'
import '../tools/tools.css'

export default function Settings() {
  const [pending,setPending] = useState<Awaited<ReturnType<typeof readBackup>>>()
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [error,setError] = useState('')
  function clear() { setMessage(''); setError(''); setPending(undefined) }
  async function inspect(file: File) {
    clear()
    setBusy(true)
    try { setPending(await readBackup(file)) }
    catch { setError('Choose a valid PDF MASTER settings backup up to 8 MiB.') }
    finally { setBusy(false) }
  }
  return <section className="tool-work">
    <h1>Settings</h1>
    <p className="lead">Move your preferences and saved workflows between browsers or installations.</p>
    <section className="work-card">
      <h2>Back up this browser</h2>
      <p className="lead">The JSON includes your theme, favorites and saved steps, including watermark text. PDFs, passwords and AI conversations stay out of the backup.</p>
      <button className="primary-action process-action" disabled={busy} onClick={()=>{
        clear()
        try { exportSettings() } catch { setError('Export failed. Check browser storage and saved templates.') }
      }}><Download size={16}/> Export backup</button>
    </section>
    <section className="work-card">
      <h2>Restore a backup</h2>
      <p className="lead">Restore the saved theme and merge favorites and templates. Existing templates take priority when names match.</p>
      <div className="setting">
        <label htmlFor="backup-file">Settings backup (.json)</label>
        <input type="file" id="backup-file" accept=".json,application/json" disabled={busy} onChange={e=>{
          const file=e.currentTarget.files?.[0]
          e.currentTarget.value=''
          if (file) void inspect(file)
        }}/>
      </div>
      {pending && <>
        <p className="lead">{pending.theme} theme · {pending.favorites.length} favorites · {pending.templates.length} templates</p>
        <div className="result-bar">
          <button className="primary-action" onClick={()=>{
            clear()
            try { setMessage(restoreSettings(pending)) } catch { setError('Restore failed. Check storage permissions and available space.') }
          }}><Upload size={16}/> Restore settings</button>
          <button className="basic-button" onClick={clear}>Cancel</button>
        </div>
      </>}
    </section>
    {message && <p className="lead" role="status">{message}</p>}
    {error && <p className="tool-error" role="alert">{error}</p>}
    <Link className="text-action reset-tool" to="/workflows">Open workflows</Link>
  </section>
}
