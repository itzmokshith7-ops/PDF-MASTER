import { executeSteps } from '../workflows/execute'
import { validate, type Step } from '../workflows/model'
import { workerJob } from '../tools/jobs'
import { toolById } from '../tools/registry'
import type { Progress, Result, Settings, Source, Tool } from '../tools/types'

export interface BatchEntry {
  input: string
  output?: string
  message: string
}

function outputName(name: string, operation: string, index: number) {
  // Keep every archive member on one level and unique on case-insensitive filesystems.
  const stem = name.replace(/\.pdf$/i, '').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '_').trim()
  const safe = Array.from(stem).slice(0, 64).join('') || 'document'
  return String(index + 1).padStart(2, '0') + '-' + safe + '-' + operation + '.pdf'
}

export async function runBatch(batch: Tool, sources: Source[], settings: Settings,
  signal: AbortSignal, progress: Progress, steps?: Step[]): Promise<Result> {
  const tool = toolById.get(batch.operation ?? '')
  if (steps) validate(steps)
  else if (!tool || tool.engine !== 'pdf-lib' || tool.inputs.maxFiles !== 1 || tool.limits.maxOutputs !== 1)
    throw new Error('Invalid batch configuration.')
  const files: File[] = []
  const entries: BatchEntry[] = []
  let remaining = batch.limits.maxPages
  let bytes = 0
  for (const [i, source] of sources.entries()) {
    signal.throwIfAborted()
    const report: Progress = (part, label) =>
      progress(.9 * (i + part) / sources.length, 'File ' + (i+1) + ' of ' + sources.length + ' · ' + label)
    report(0, 'Checking ' + source.file.name)
    const itemSignal = AbortSignal.any([signal, AbortSignal.timeout(steps ? 180000 : 30000)])
    try {
      const pages = await workerJob<number>({action:'count-pages', file:source.file}, itemSignal, () => {})
      if (pages > remaining) throw new Error('Exceeds the remaining page budget. Run this file separately.')
      remaining -= pages
      const checked = {...source,pages}
      const update: Progress = (part,label)=>report(.15 + .85 * part,label)
      let result: Result
      if (steps) {
        result = await executeSteps(steps,checked,itemSignal,update)
      } else {
        report(.15, tool!.name)
        result = await workerJob<Result>({action:'run', tool:tool!, settings, sources:[checked]}, itemSignal, update)
      }
      const pdf = result.files[0]
      if (result.files.length !== 1 || pdf.type !== 'application/pdf') throw new Error('Invalid PDF output.')
      if (bytes + pdf.size > 64 * 1024 * 1024) throw new Error('Combined output exceeds 64 MiB. Try a smaller batch.')
      bytes += pdf.size
      const output = outputName(source.file.name, steps ? 'workflow' : tool!.id, i)
      files.push(new File([pdf], output, { type: pdf.type }))
      entries.push({input:source.file.name, output, message:result.note ?? 'Completed'})
    } catch (error) {
      signal.throwIfAborted()
      const message = error instanceof Error ? error.message : 'Could not process this file.'
      entries.push({input:source.file.name, message:itemSignal.aborted ? 'File timed out. Try a smaller PDF.' : message})
    }
  }
  const note = files.length + ' of ' + sources.length + ' completed. ' + (sources.length - files.length) + ' failed.'
  const result: Result = {files, entries, note}
  if (files.length) {
    progress(.95, 'Packing completed PDFs')
    try {
      result.archive = await workerJob<File>({ action:'archive', files }, signal, progress)
    } catch {
      signal.throwIfAborted()
      result.note += ' ZIP creation failed. Download the completed files individually.'
    }
  }
  return result
}
