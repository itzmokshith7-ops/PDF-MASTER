import { create } from 'zustand'
import { modules } from '../../modules/catalog/catalog'

type Theme = 'light' | 'dark'
export const themeKey = 'pdf-master.theme.v1'
export const favoritesKey = 'pdf-master.favorites.v1'

function read(key: string) {
  try { return window.localStorage.getItem(key) } catch { return null }
}
function save(key: string, value: string) {
  try { window.localStorage.setItem(key, value); return true } catch { return false }
}
function readTheme(): Theme {
  return read(themeKey) === 'light' ? 'light' : 'dark'
}
function readFavorites(): string[] {
  try {
    const ids: unknown = JSON.parse(read(favoritesKey) ?? '[]')
    return Array.isArray(ids) ? modules.filter(item => ids.includes(item.id)).map(item => item.id) : []
  } catch { return [] }
}

interface Preferences {
  theme: Theme
  favorites: string[]
  saveFailed: boolean
  toggleTheme: () => void
  toggleFavorite: (id: string) => void
}
export const usePreferences = create<Preferences>((set, get) => ({
  theme: readTheme(),
  favorites: readFavorites(),
  saveFailed: false,
  toggleTheme() {
    const theme = get().theme === 'dark' ? 'light' : 'dark'
    set({ theme, saveFailed: !save(themeKey, theme) })
  },
  toggleFavorite(id) {
    const current = get().favorites
    const favorites = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
    set({ favorites, saveFailed: !save(favoritesKey, JSON.stringify(favorites)) })
  },
}))

window.addEventListener('storage', event => {
  if (!event.key || event.key === favoritesKey) usePreferences.setState({ favorites: readFavorites() })
  if (!event.key || event.key === themeKey) usePreferences.setState({ theme: readTheme() })
})
