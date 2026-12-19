export const markWidth = 28
export const markHeight = 6
export interface PageMark {
  page: number
  left: number
  top: number
  kind: 'Label' | 'Highlight'
  text: string
}

export function readMarks(value: string, pages: number): PageMark[] {
  const marks: unknown = JSON.parse(value)
  if (!Array.isArray(marks) || marks.length > 100) throw new Error('Use up to 100 marks per PDF.')
  for (const m of marks) {
    if (!m || !Number.isInteger(m.page) || m.page < 1 || m.page > pages ||
        !Number.isFinite(m.left) || m.left < 0 || m.left > 100 - markWidth ||
        !Number.isFinite(m.top) || m.top < 0 || m.top > 100 - markHeight ||
        !['Label', 'Highlight'].includes(m.kind) || typeof m.text !== 'string' ||
        (m.kind === 'Label' && (!m.text.trim() || m.text.length > 80 || /[\x00-\x1f]/.test(m.text))))
      throw new Error('A mark has an invalid page, position or label.')
  }
  return marks
}
