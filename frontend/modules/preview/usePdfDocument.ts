import { useEffect, useState } from 'react'
import { PasswordResponses } from 'pdfjs-dist'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { loadLocalPdf } from './pdfEngine'
import { maxPages, validateFile } from './policy'

type DocumentState =
  | { kind: 'loading' }
  | { kind: 'password'; incorrect: boolean; unlock: (password: string) => void }
  | { kind: 'ready'; pdf: PDFDocumentProxy }
  | { kind: 'error'; message: string }

export function usePdfDocument(file: File) {
  const [state, setState] = useState<DocumentState>({ kind: 'loading' })
  useEffect(() => {
    let active = true
    let task: PDFDocumentLoadingTask | undefined
    let timer: number | undefined

    function dispose() {
      active = false
      window.clearTimeout(timer)
      const pending = task
      task = undefined
      if (pending) void pending.destroy().catch(() => {})
    }
    function fail(message: string) {
      if (!active) return
      setState({ kind: 'error', message })
      dispose()
    }
    function startDeadline() {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => fail('Opening this PDF took too long. Try a smaller document.'), 30000)
    }
    async function open() {
      const issue = await validateFile(file)
      if (!active) return
      if (issue) { fail(issue); return }
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (!active) return
      task = loadLocalPdf(bytes)
      task.onPassword = (provide: (value: string) => void, reason: number) => {
        if (!active) return
        window.clearTimeout(timer)
        setState({ kind: 'password', incorrect: reason === PasswordResponses.INCORRECT_PASSWORD,
          unlock(password) {
            if (!active) return
            setState({ kind: 'loading' })
            startDeadline()
            provide(password)
          },
        })
      }
      const pdf = await task.promise
      if (!active) return
      window.clearTimeout(timer)
      if (pdf.numPages < 1) { fail('This document has no pages.'); return }
      if (pdf.numPages > maxPages) { fail(`This PDF exceeds the ${maxPages}-page preview limit.`); return }
      setState({ kind: 'ready', pdf })
    }
    startDeadline()
    void open().catch(() => fail('This PDF could not be opened. It may be damaged or unsupported.'))
    return dispose
  }, [file])
  return state
}
