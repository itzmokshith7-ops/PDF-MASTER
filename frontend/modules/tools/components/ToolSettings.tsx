import { AnnotationEditor } from './AnnotationEditor'
import { useRef } from 'react'
import { ChevronLeft, ChevronRight, GripVertical } from 'lucide-react'
import { pageIndices } from '../engines/pages'
import type { Settings, Tool } from '../types'

function PageOrder({ value, count, change }: { value: string; count: number; change: (value: string) => void }) {
  const dragged = useRef<number | null>(null)
  let order: number[]
  try { order = pageIndices(value, count) } catch { order = [] }
  if (order.length !== count || !count) return null
  function move(from: number, to: number) {
    const next = [...order]
    next.splice(to, 0, next.splice(from, 1)[0])
    change(next.map(i => i + 1).join(','))
  }
  return <ol className="order-grid" aria-label="Page order tiles">{order.map((page, i) =>
    <li key={page} draggable onDragStart={event => {
      dragged.current = i
      event.dataTransfer.setData('text/plain', String(i))
    }} onDragEnd={() => { dragged.current = null }} onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); if (dragged.current !== null) move(dragged.current, i); dragged.current = null }}>
      <GripVertical size={14} aria-hidden="true" /> Page {page + 1}
      <button type="button" disabled={!i} aria-label={'Move page ' + (page + 1) + ' earlier'} onClick={() => move(i, i - 1)}><ChevronLeft size={16} /></button>
      <button type="button" disabled={i === order.length - 1} aria-label={'Move page ' + (page + 1) + ' later'} onClick={() => move(i, i + 1)}><ChevronRight size={16} /></button>
    </li>)}</ol>
}

export function ToolSettings({ tool, settings, count, change, file, prefix = '' }: { prefix?: string; file?: File; tool: Tool; settings: Settings; count: number; change: (key: string, value: string) => void }) {
  return <>{tool.options.map(opt => opt.type === 'annotations' ? (file && <AnnotationEditor key={opt.key} file={file} value={settings[opt.key]} change={v => change(opt.key, v)} />) : <div className="setting" key={opt.key}>
    <label htmlFor={prefix + 'opt-' + opt.key}>{opt.label}</label>
    {opt.type === 'select' ? <select id={prefix + 'opt-' + opt.key} aria-describedby={opt.hint ? prefix + 'hint-' + opt.key : undefined} value={settings[opt.key]} onChange={e => change(opt.key, e.target.value)}>
      {opt.choices?.map(value => <option key={value}>{value}</option>)}</select>
      : <input id={prefix + 'opt-' + opt.key} type={opt.type === 'password' ? 'password' : opt.type === 'number' ? 'number' : 'text'} autoComplete={opt.type === 'password' ? 'off' : undefined} value={settings[opt.key]}
        min={opt.min} max={opt.max} maxLength={opt.key === 'text' ? 80 : opt.key === 'question' ? 800 : 4000}
        aria-describedby={opt.hint ? prefix + 'hint-' + opt.key : undefined} onChange={e => change(opt.key, e.target.value)} />}
    {opt.hint && <small id={prefix + 'hint-' + opt.key}>{opt.hint}</small>}
    {opt.type === 'order' && <PageOrder value={settings[opt.key]} count={count} change={v => change(opt.key, v)} />}
  </div>)}</>
}
