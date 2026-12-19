import { runTool, workerJob } from '../tools/jobs'
import type { Progress, Source } from '../tools/types'
import { operations, type Step } from './model'

export async function executeSteps(steps: Step[], source: Source, signal: AbortSignal, report: Progress) {
  let current = source
  const notes: string[] = []
  for (const [i,step] of steps.entries()) {
    signal.throwIfAborted()
    const tool = operations.find(t=>t.id === step.id)!
    const label = 'Step ' + (i+1) + '/' + steps.length + ' · ' + tool.name
    const progress: Progress = (part,message) => report((i+part)/steps.length, label + ' · ' + message)
    progress(0,'Starting')
    try {
      const result = await runTool(tool,[current],step.settings,signal,progress)
      const file = result.files[0]
      if (result.files.length !== 1 || file.type !== 'application/pdf') throw new Error('Expected one PDF.')
      const pages = await workerJob<number>({action:'count-pages',file},signal,()=>{})
      if (pages > tool.limits.maxPages) throw new Error('Output exceeds the page limit.')
      current = {file,pages}
      if (result.note) notes.push(tool.name + ' — ' + result.note)
    } catch (error) {
      signal.throwIfAborted()
      throw new Error(label + ' — ' + (error instanceof Error ? error.message : 'Could not finish.'))
    }
  }
  return {files:[current.file],note:[steps.length + ' steps completed.',...notes].join(' ')}
}
