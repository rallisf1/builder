import { getEmptyValue } from './field-content.js'

export function collectionSlug(value) {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? value : null
}

export function recordValues(base, record, locale) {
  return Object.fromEntries(base.fields.map((field) => [
    field.key, record.content?.[locale]?.[field.key] ?? getEmptyValue(field),
  ]))
}

export function collectionQuery(config, record) {
  const scope = config?.scope || 'all'
  const parent = scope === 'children' ? config.parent === 'current' ? record?.id : config.parent : null
  const numericLimit = Number(config?.limit)
  return {
    base: config?.base, scope, parent: parent ?? null, order: config?.order || 'created_at',
    direction: config?.direction === 'asc' ? 'asc' : 'desc',
    limit: Number.isSafeInteger(numericLimit) && numericLimit > 0 ? Math.min(numericLimit, 100) : 10,
    filter: config?.filter?.field ? config.filter : null,
  }
}

export function collectionContext(snapshot) {
  const bases = new Map((snapshot.bases ?? []).map((base) => [base.id, base]))
  const templates = new Map((snapshot.base_pages ?? []).map((rule) => [rule.page, rule]))
  const byBase = new Map([...templates.values()].map((rule) => [rule.base, rule]))
  const pages = new Map(snapshot.pages.map((page) => [page.id, page]))
  const visible = new Map()
  const records = new Map()
  const children = new Map()
  for (const record of snapshot.base_records ?? []) {
    if (!record.published) continue
    visible.set(record.id, record)
    if (!records.has(record.base)) records.set(record.base, [])
    records.get(record.base).push(record)
    const key = record.base + ':' + (record.parent ?? '')
    if (!children.has(key)) children.set(key, [])
    children.get(key).push(record)
  }

  function locales(record) {
    const rule = byBase.get(record.base)
    const page = rule && pages.get(rule.page)
    return Object.keys(page?.content || {}).filter((locale) => locale === 'en' || Object.hasOwn(record.content ?? {}, locale))
  }

  function url(record, locale) {
    const rule = byBase.get(record.base)
    if (!rule || !locales(record).includes(locale)) return null
    const base = bases.get(record.base)
    const slug = collectionSlug(recordValues(base, record, 'en')[rule.slug_field])
    return slug ? '/' + (locale === 'en' ? '' : locale + '/') + rule.prefix + '/' + slug + '/' : null
  }

  function summary(record, locale) {
    return { id: record.id, name: record.name, url: url(record, locale) }
  }

  function project(record, locale) {
    const base = bases.get(record.base)
    const ancestors = []
    const seen = new Set([record.id])
    let parent = visible.get(record.parent)
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id)
      ancestors.unshift(summary(parent, locale))
      parent = visible.get(parent.parent)
    }
    return {
      ...recordValues(base, record, locale),
      ...summary(record, locale),
      parent: ancestors.at(-1) ?? null,
      ancestors,
    }
  }

  const queryCache = new Map()
  const scalar = (value) => ['string', 'number', 'boolean'].includes(typeof value)
  function query(config, locale, record) {
    const options = collectionQuery(config, record)
    const { scope, parent, order: sort, direction, limit, filter } = options
    const base = bases.get(options.base)
    if (!base || (scope === 'children' && !parent)) return []
    const key = JSON.stringify([locale, options])
    if (queryCache.has(key)) return queryCache.get(key)
    const definitions = new Map(base.fields.map((field) => [field.key, field]))
    const field = (row, key) => {
      if (key === 'name' || key === 'created_at') return row[key]
      const definition = definitions.get(key)
      if (!definition) return undefined
      const value = row.content?.[locale]?.[key] ?? getEmptyValue(definition)
      const type = definition.type === 'number' ? 'number' : definition.type === 'switch' ? 'boolean' : 'string'
      return typeof value === type ? value : undefined
    }
    const group = scope === 'children' || scope === 'roots' ? children.get(base.id + ':' + (parent ?? '')) : records.get(base.id)
    const rows = (group ?? []).filter((row) => {
      if (locale !== 'en' && !Object.hasOwn(row.content ?? {}, locale)) return false
      if (!filter) return true
      const value = field(row, filter.field)
      const target = filter.value
      if (!scalar(value) || typeof value !== typeof target) return false
      switch (filter.operator) {
        case 'ne': return value !== target
        case 'gt': return value > target
        case 'lt': return value < target
        case 'contains': return typeof value === 'string' && value.toLowerCase().includes(target.toLowerCase())
        default: return value === target
      }
    })
    rows.sort((a, b) => {
      const first = field(a, sort)
      const second = field(b, sort)
      if (first === undefined || second === undefined) {
        return first === second ? a.id.localeCompare(b.id) : first === undefined ? 1 : -1
      }
      const order = first < second ? -1 : first > second ? 1 : 0
      return order * (direction === 'asc' ? 1 : -1) || a.id.localeCompare(b.id)
    })
    const result = rows.slice(0, limit).map((row) => project(row, locale))
    queryCache.set(key, result)
    return result
  }

  function blockProps(symbol, props, locale, record) {
    if (record && Object.hasOwn(props, 'record')) throw new Error('“record” is reserved on Base Pages.')
    const resolved = { ...props }
    for (const field of symbol.fields) {
      if (field.type === 'base-records') resolved[field.key] = query(props[field.key], locale, record)
    }
    if (record) resolved.record = project(record, locale)
    return resolved
  }

  return { templates, records, locales, url, project, query, blockProps }
}

export function remapCollections(snapshot, site, pageIds, createId, rewrite = (value) => value) {
  const baseIds = new Map((snapshot.bases ?? []).map(({ id }) => [id, createId()]))
  const recordIds = new Map((snapshot.base_records ?? []).map(({ id }) => [id, createId()]))
  function ref(map, id) {
    if (id == null) return null
    if (!map.has(id)) throw new Error('A base item refers to a record, page, or base outside this site.')
    return map.get(id)
  }
  function remapQueries(value) {
    if (Array.isArray(value)) return value.map(remapQueries)
    if (!value || typeof value !== 'object') return value
    if (baseIds.has(value.base) && ('scope' in value || 'order' in value || 'limit' in value)) {
      return { ...value, base: baseIds.get(value.base), parent: value.parent === 'current' ? 'current' : recordIds.get(value.parent) ?? null }
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remapQueries(item)]))
  }
  return {
    transformContent: (value) => remapQueries(rewrite(value)),
    bases: (snapshot.bases ?? []).map((base) => ({
      ...base, id: ref(baseIds, base.id), site, parent_base: ref(baseIds, base.parent_base), fields: rewrite(base.fields),
    })),
    base_records: (snapshot.base_records ?? []).map((record) => ({
      ...record, id: ref(recordIds, record.id), site, base: ref(baseIds, record.base),
      parent: ref(recordIds, record.parent), content: rewrite(record.content),
    })),
    base_pages: (snapshot.base_pages ?? []).map((page) => ({
      ...page, page: ref(pageIds, page.page), site, base: ref(baseIds, page.base),
    })),
  }
}

export function previewCollectionProps(fields, data, context, sectionId) {
  const resolved = { ...data }
  for (const field of fields ?? []) {
    if (field.type === 'base-records') resolved[field.key] = context?.props[sectionId]?.[field.key] ?? []
  }
  if (context?.record && !Object.hasOwn(resolved, 'record')) resolved.record = context.record
  return resolved
}
