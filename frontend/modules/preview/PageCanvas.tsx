import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist'

interface Props { pdf: PDFDocumentProxy; page: number; zoom: string; overlay?: ReactNode }

export function PageCanvas({ pdf, page, zoom, overlay }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [status, setStatus] = useState('Rendering page…')

  useEffect(() => {
    const el = frame.current!
    const observer = new ResizeObserver(entries => setWidth(Math.floor(entries[0].contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!width) return
    const holder = surface.current!
    let active = true
    let currentPage: PDFPageProxy | undefined
    let renderTask: RenderTask | undefined
    const canvas = document.createElement('canvas')
    frame.current?.scrollTo(0, 0)
    setStatus('Rendering page…')
    const timer = window.setTimeout(() => {
      active = false
      renderTask?.cancel()
      setStatus('Rendering took too long. Choose another page or close this document.')
    }, 30000)
    async function render() {
      const proxy = await pdf.getPage(page)
      if (!active) return
      currentPage = proxy
      const natural = proxy.getViewport({ scale: 1 })
      if (![natural.width, natural.height].every(value => Number.isFinite(value) && value > 0)) {
        throw new Error('Unsupported dimensions')
      }
      const requested = zoom === 'fit' ? width / natural.width : Number(zoom) * 96 / 72
      const scale = Math.min(requested, 4096 / natural.width, 8192 / natural.height)
      const viewport = proxy.getViewport({ scale })
      const density = Math.min(window.devicePixelRatio || 1, 2, 8192 / Math.max(viewport.width, viewport.height),
        Math.sqrt(4_000_000 / (viewport.width * viewport.height)))
      canvas.width = Math.max(1, Math.floor(viewport.width * density))
      canvas.height = Math.max(1, Math.floor(viewport.height * density))
      canvas.style.width = viewport.width + 'px'
      canvas.style.height = viewport.height + 'px'
      canvas.setAttribute('role', 'img')
      canvas.setAttribute('aria-label', 'Preview of page ' + page)
      renderTask = proxy.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] })
      await renderTask.promise
      if (!active) return
      holder.replaceChildren(canvas)
      setStatus('')
    }
    void render().catch(() => { if (active) setStatus('This page could not be rendered. Try another page or document.') }).finally(() => window.clearTimeout(timer))
    return () => {
      active = false
      renderTask?.cancel()
      window.clearTimeout(timer)
      currentPage?.cleanup()
      canvas.remove()
      canvas.width = canvas.height = 0
    }
  }, [pdf, page, zoom, width])

  return <div className="page-frame" ref={frame} aria-label="Page preview">
    {status && <p className="render-status" role="status">{status}</p>}
    <div className="canvas-surface"><div className="page-paper"><div ref={surface} />
      {!status && overlay}</div></div>
  </div>
}
