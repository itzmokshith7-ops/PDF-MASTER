import { moduleIcon } from './catalog'

export function ModuleIcon({ id }: { id: string }) {
  const Icon = moduleIcon(id)
  return <span className={'module-icon tone-' + id} aria-hidden="true"><Icon size={24} strokeWidth={1.65} /></span>
}
