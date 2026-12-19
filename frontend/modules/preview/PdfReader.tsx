import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { PageCanvas } from './PageCanvas'
import { PageText } from './PageText'
import manifest from './manifest.json'

export function PdfReader({ pdf }: { pdf: PDFDocumentProxy }) {
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(manifest.options.zoom.default)
  return <div className="reader">
    <div className="reader-tools">
      <div className="page-controls" role="group" aria-label="Page navigation">
        <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage(n => Math.max(1, n - 1))}><ChevronLeft size={18} /></button>
        <label className="sr-only" htmlFor="page-number">Go to page</label>
        <select id="page-number" value={page} onChange={event => setPage(Number(event.target.value))}>
          {Array.from({ length: pdf.numPages }, (_, i) => <option key={i} value={i + 1}>Page {i + 1}</option>)}
        </select><span>of {pdf.numPages}</span>
        <button aria-label="Next page" disabled={page === pdf.numPages} onClick={() => setPage(n => Math.min(pdf.numPages, n + 1))}><ChevronRight size={18} /></button>
      </div>
      <label className="zoom">Zoom <select value={zoom} onChange={event => setZoom(event.target.value)}>
        {manifest.options.zoom.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select></label>
    </div>
    <PageCanvas pdf={pdf} page={page} zoom={zoom} />
    <PageText pdf={pdf} page={page} />
  </div>
}
