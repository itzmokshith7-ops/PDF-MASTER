import { FileText, LockKeyhole } from 'lucide-react'
import './paper.css'

export function PaperStack() {
  return (
    <div className="paper-scene" aria-hidden="true">
      <div className="paper-halo" />
      <div className="paper-stack">
        <div className="sheet sheet-back" />
        <div className="sheet sheet-middle" />
        <div className="sheet sheet-front">
          <i className="fold" />
          <FileText className="paper-mark" size={23} strokeWidth={1.4} />
          <b>PDF</b>
          <div className="paper-rule" /><div className="paper-rule short" />
          <div className="paper-plot"><i /><i /><i /><i /><i /><i /><i /></div>
        </div>
        <div className="lock-tile"><LockKeyhole size={27} strokeWidth={1.65} /></div>
      </div>
    </div>
  )
}
