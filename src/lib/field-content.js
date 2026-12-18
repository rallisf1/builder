export function getEmptyValue(field) {
  if (field.default !== undefined) return field.default
  switch (field.type) {
    case 'base-records': return { base: '', order: 'created_at', direction: 'desc', limit: 10, scope: 'all' }
    case 'repeater': return []
    case 'group': return Object.fromEntries(field.fields.map((child) => [child.key, getEmptyValue(child)]))
    case 'image': return { url: '', src: '', alt: '', size: null }
    case 'markdown': return { html: '', markdown: '' }
    case 'link': return { label: '', url: '' }
    case 'switch': return true
    default: return ''
  }
}

export function get_content_with_static({ component, symbol, loc }) {
  if (!symbol) return { en: {} }
  const instance = component.content?.[loc]
  const shared = symbol.content?.[loc]
  return structuredClone(Object.fromEntries(symbol.fields.map((field) => {
    const value = field.is_static ? shared?.[field.key] : instance?.[field.key]
    return [field.key, value === undefined ? (shared?.[field.key] ?? getEmptyValue(field)) : value]
  })))
}
