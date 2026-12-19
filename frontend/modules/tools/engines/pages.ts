export function pageIndices(expression: string, count: number) {
  const raw = expression.trim()
  if (raw.toLowerCase() === 'all') return Array.from({ length: count }, (_, i) => i)
  if (!raw || raw.length > 4000) throw new Error('Enter a valid page selection.')
  const selected = new Set<number>()
  for (const token of raw.split(',')) {
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token.trim())
    if (!match) throw new Error('Use page numbers and ascending ranges, for example 1-3,5.')
    const first = Number(match[1])
    const last = Number(match[2] ?? first)
    if (first < 1 || last > count || first > last) throw new Error(`Choose pages between 1 and ${count}.`)
    for (let n = first; n <= last; n++) {
      if (selected.has(n - 1)) throw new Error('Each selected page must appear only once.')
      selected.add(n - 1)
    }
  }
  return [...selected]
}
