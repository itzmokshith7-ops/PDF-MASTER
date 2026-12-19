import { modules } from '../catalog/catalog'
import { validateTemplates, readTemplates, storageKey, type Template } from '../workflows/model'
import { themeKey, favoritesKey, usePreferences } from '../../src/preferences/store'

interface Backup {
  format: 'pdf-master-settings-v1'
  theme: 'light' | 'dark'
  favorites: string[]
  templates: Template[]
}
const maximum = 8 * 1024 * 1024

export function exportSettings() {
  const { theme, favorites } = usePreferences.getState()
  const data: Backup = {format:'pdf-master-settings-v1', theme, favorites, templates:readTemplates()}
  const file = new Blob([JSON.stringify(data)], {type:'application/json'})
  if (file.size > maximum) throw new Error('This backup exceeds 8 MiB.')
  const link = document.createElement('a')
  link.download = 'pdf-master-settings.json'
  link.href = URL.createObjectURL(file)
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export async function readBackup(file: File): Promise<Backup> {
  if (!file.size || file.size > maximum) throw new Error('Choose a nonempty backup up to 8 MiB.')
  const data = JSON.parse(await file.text())
  if (data?.format !== 'pdf-master-settings-v1' || !['light','dark'].includes(data.theme) ||
      !Array.isArray(data.favorites) || data.favorites.some((id: unknown) => !modules.some(m => m.id === id)) ||
      new Set(data.favorites).size !== data.favorites.length)
    throw new Error('Invalid backup.')
  validateTemplates(data.templates)
  const templates = data.templates.map(({name,steps}:Template) => ({
    name, steps:steps.map(({id,settings})=>({id,settings}))
  }))
  if (new Set(templates.map((t:Template)=>t.name)).size !== templates.length) throw new Error('Duplicate templates.')
  return {format:data.format, theme:data.theme, favorites:data.favorites, templates}
}

export function restoreSettings(data: Backup) {
  const existing = readTemplates()
  const names = new Set(existing.map(t=>t.name))
  const additions = data.templates.filter(t=>!names.has(t.name))
  const favorites = [...new Set([...usePreferences.getState().favorites, ...data.favorites])]
  const changes = new Map([
    [themeKey,data.theme],
    [favoritesKey,JSON.stringify(favorites)],
    [storageKey,JSON.stringify([...existing,...additions])]
  ])
  const originals = new Map<string,string | null>()
  try {
    for (const [key,value] of changes) {
      const before = localStorage.getItem(key)
      localStorage.setItem(key,value)
      originals.set(key,before)
    }
  } catch (error) {
    for (const [key,value] of [...originals].reverse()) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key,value)
    }
    throw error
  }
  usePreferences.setState({theme:data.theme,favorites,saveFailed:false})
  return 'Restored theme and favorites. Added ' + additions.length + ' templates. Kept ' +
    (data.templates.length-additions.length) + ' existing templates with matching names.'
}
