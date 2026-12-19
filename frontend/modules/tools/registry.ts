import type { Tool } from './types'
const manifests = import.meta.glob<Tool>('./manifests/*/*.json', { eager: true, import: 'default' })
export const browserOnly = import.meta.env.VITE_BROWSER_ONLY === 'true'
export const tools = Object.values(manifests).filter(tool => !browserOnly || tool.location === 'browser').sort((a, b) => a.name.localeCompare(b.name))
export const toolById = new Map(tools.map(tool => [tool.id, tool]))
