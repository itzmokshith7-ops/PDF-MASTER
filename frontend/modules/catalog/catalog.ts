import { ArrowRightLeft, BookOpen, FileCheck2, FileText, Files, FolderOpen, GitCompareArrows, Image, Layers3, Minimize2, PenLine, ScanText, Shield, Workflow, ListChecks } from 'lucide-react'
import { browserOnly, tools } from '../tools/registry'
import records from './modules.json'

const icons = {
  organize: Layers3, convert: ArrowRightLeft, edit: PenLine, compress: Minimize2,
  security: Shield, ocr: ScanText, ai: BookOpen, images: Image, documents: FileText,
  sign: FileCheck2, compare: GitCompareArrows, forms: ListChecks, batch: Files,
  files: FolderOpen, automation: Workflow,
}
export type ModuleEntry = typeof records[number]
export const modules = records.filter(item => !browserOnly || item.id !== 'ai')
export function moduleIcon(id: string) {
  return Object.hasOwn(icons, id) ? icons[id as keyof typeof icons] : FileText
}
export function matchesQuery(module: ModuleEntry, query: string) {
  const availableNames = tools.filter(tool => tool.category === module.id).map(tool => tool.name)
  const haystack = [module.name, module.description, ...module.tools, ...availableNames].join(' ').toLowerCase()
  return query.trim().toLowerCase().split(/\s+/).every(word => haystack.includes(word))
}
