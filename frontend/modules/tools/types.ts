export interface Option {
  key: string; label: string; type: 'text' | 'select' | 'number' | 'order' | 'password' | 'annotations'; default: string
  hint?: string; choices?: string[]; min?: number; max?: number
}
export interface Tool {
  operation?: string
  operations?: string[]
  id: string; category: string; name: string; description: string; engine: string; location: string
  inputs: { kind: 'pdf' | 'images' | 'office'; minFiles: number; maxFiles: number; roles?: string[] }
  options: Option[]
  limits: { maxInputMiB: number; maxPages: number; maxOutputs: number; maxSelectedPages?: number; maxSteps?: number }
}
export type Settings = Record<string, string>
export interface Source { file: File; pages: number }
export interface Result {
  entries?: import('../batch/runBatch').BatchEntry[]
  ai?: import('../ai/source').AiResult; files: File[]; previewText?: string; note?: string; archive?: File }
export type Progress = (fraction: number, message: string) => void
export type Request =
  | { action: 'inspect'; tool: Tool; files: File[] }
  | { action: 'count-pages'; file: File }
  | { action: 'prepare-office'; file: File }
  | { action: 'run'; tool: Tool; sources: Source[]; settings: Settings }
  | { action: 'archive'; files: File[] }
