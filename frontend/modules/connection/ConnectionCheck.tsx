import './connection.css'
import { ArrowUpRight, ChevronRight, Code2, Laptop, RefreshCw, Server } from 'lucide-react'
import { endpoint } from './health'
import { useConnection } from './useConnection'

const labels = { checking: 'Checking…', connected: 'Connected', unavailable: 'Unavailable' }

export function ConnectionCheck() {
  const { check, retry } = useConnection()
  return (
    <section className="panel" data-state={check.state} aria-labelledby="panel-title">
      <div className="panel-head flex items-start justify-between gap-3">
        <h2 id="panel-title">API connection</h2>
        <div className="status" role="status"><span className="dot" />{labels[check.state]}</div>
      </div>
      <div className="diagram" aria-hidden="true">
        <div className="node"><span><Laptop /></span>Browser</div>
        <div className="wire" />
        <div className="node"><span><Server /></span>Local API</div>
      </div>
      <dl className="metrics">
        <div><dt>Endpoint</dt><dd><code>{endpoint}</code></dd></div>
        <div><dt>Round trip</dt><dd>{check.state === 'connected' ? `${check.latency} ms` : '—'}</dd></div>
        <div><dt>Last checked</dt><dd>{check.state === 'checking' ? '—' : check.checked.toLocaleTimeString()}</dd></div>
      </dl>
      {check.state === 'unavailable' && (
        <div className="notice" role="alert">
          <strong>{check.message}</strong>
          <p>Check the API server and try again.</p>
        </div>
      )}
      {check.state === 'connected' && (
        <details className="payload">
          <summary><Code2 size={16} /> View API response <ChevronRight size={15} className="chevron" /></summary>
          <pre>{JSON.stringify(check.data, null, 2)}</pre>
        </details>
      )}
      <div className="panel-actions">
        <button type="button" onClick={retry} disabled={check.state === 'checking'}>
          <RefreshCw size={16} aria-hidden="true" /> Check again
        </button>
        {check.state === 'connected' && <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer">
          API schema <ArrowUpRight size={15} aria-hidden="true" />
        </a>}
      </div>
    </section>
  )
}
