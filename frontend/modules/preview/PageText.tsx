import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export function PageText({ pdf, page }: { pdf: PDFDocumentProxy; page: number }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!open) return
    let active = true
    setText('Reading page text…')
    async function read() {
      const proxy = await pdf.getPage(page)
      if (!active) return
      const content = await proxy.getTextContent()
      if (!active) return
      const parts = content.items.flatMap(item => 'str' in item ? [item.str + (item.hasEOL ? '\n' : ' ')] : [])
      setText(parts.join('').trim() || 'No embedded text on this page.')
    }
    void read().catch(() => { if (active) setText('Page text is unavailable.') })
    return () => { active = false }
  }, [open, pdf, page])
  return <details className="page-text" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Page text</summary>{open && <p aria-live="polite">{text}</p>}
  </details>
}
