import { toolById } from '../tools/registry'
import { pageIndices } from '../tools/engines/pages'
import type { Settings } from '../tools/types'

export const manifest = toolById.get('workflows')!
export const operations = manifest.operations!.map(id => toolById.get(id)!)
export const maxSteps = manifest.limits.maxSteps!
export interface Step { id: string; settings: Settings }
export interface Template { name: string; steps: Step[] }

export function newStep(id: string): Step {
  const tool = toolById.get(id)!
  return { id, settings: Object.fromEntries(tool.options.map(opt => [opt.key,opt.default])) }
}

export function validate(steps: Step[]) {
  if (!Array.isArray(steps) || !steps.length || steps.length > maxSteps)
    throw new Error('Choose between 1 and ' + maxSteps + ' steps.')
  for (const [i, step] of steps.entries()) {
    const tool = operations.find(t => t.id === step?.id)
    if (!tool || !step.settings || typeof step.settings !== 'object' || Array.isArray(step.settings))
      throw new Error('Unsupported workflow step.')
    if (Object.keys(step.settings).length !== tool.options.length) throw new Error('Unexpected workflow settings.')
    for (const opt of tool.options) {
      const value = step.settings[opt.key]
      const prefix = 'Step ' + (i+1) + ' · ' + opt.label + ' — '
      if (typeof value !== 'string' || !value.trim() || value.length > 4000)
        throw new Error(prefix + 'enter a value.')
      if (opt.key === 'pages') {
        try { pageIndices(value, manifest.limits.maxPages) }
        catch (e) { throw new Error(prefix + (e as Error).message) }
      }
      if (opt.type === 'number' && (!/^\d+$/.test(value) || +value < opt.min! || +value > opt.max!))
        throw new Error(prefix + 'choose a number from ' + opt.min + ' to ' + opt.max + '.')
      if (opt.type === 'select' && !opt.choices?.includes(value)) throw new Error(prefix + 'choose a listed option.')
      if (opt.key === 'text' && value.length > 80) throw new Error(prefix + 'use up to 80 characters.')
    }
  }
}

export const storageKey = 'pdf-master.workflows.v1'
export function readTemplates(): Template[] {
  return validateTemplates(JSON.parse(localStorage.getItem(storageKey) ?? '[]'))
}

export function validateTemplates(list: unknown): Template[] {
  if (!Array.isArray(list)) throw new Error('Invalid template collection.')
  for (const entry of list) {
    if (typeof entry?.name !== 'string' || !entry.name.trim() || entry.name.length > 64)
      throw new Error('Invalid template name.')
    validate(entry.steps)
  }
  return list
}

export function writeTemplates(list: Template[]) {
  localStorage.setItem(storageKey, JSON.stringify(list))
}
