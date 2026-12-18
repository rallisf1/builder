import { get_content_with_static } from '../field-content.js'
import { collectionContext } from '../collections.js'

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]))
const scriptData = (value) => JSON.stringify(value).replace(/</g, '\\u003c')

function segment(value) {
  if (!value || /[/\\\0-\x1f]/.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid page or locale path segment "${value}"`)
  }
  return value
}

export function blockModulePath(symbol, section) {
  const base = '_symbols/' + segment(symbol.id)
  return section && symbol.code.css ? base + '/' + segment(section.id) + '.js' : base + '.js'
}

function pagePath(page, locale, pages) {
  const prefix = locale === 'en' ? '' : segment(locale) + '/'
  if (page.url === 'index' || page.url === '404') return prefix + page.url + '.html'
  const parts = [segment(page.url)]
  const seen = new Set([page.id])
  let parent = page.parent
  while (parent) {
    const ancestor = pages.get(parent)
    if (!ancestor || seen.has(parent)) throw new Error(`Invalid parent chain for "${page.url}"`)
    parts.unshift(segment(ancestor.url))
    seen.add(parent)
    parent = ancestor.parent
  }
  return prefix + parts.join('/') + '/index.html'
}

export async function buildPage(snapshot, page, locale, render, options = {}) {
  const { site, sections, symbols } = snapshot
  const symbolById = new Map(symbols.map((symbol) => [symbol.id, symbol]))
  const pageSections = sections.filter(({ page: id }) => id === page.id)
  return renderPage({ site, pageSections, symbolById, collections: collectionContext(snapshot) }, page, locale, render, { ...options, resolved: options.preview ? snapshot.collection_preview : undefined })
}

async function renderPage({ site, pageSections, symbolById, collections }, page, locale, render, { preview = false, record, resolved } = {}) {
  const data = { ...site.content?.[locale], ...page.content?.[locale] }
  if (record || resolved?.record) data.record = resolved?.record ?? collections.project(record, locale)
  const head = [], styles = new Set(), body = [], hydration = []
  const global = [site.code, page.code].filter(Boolean)
  const globalCss = await render.style(global.map((code) => code.css || '').join('\n'))
  const jobs = [{
    component: {
      html: `<svelte:head>${global.map((code) => code.html?.head || '').join('\n')}<style>${globalCss}</style></svelte:head>`,
      data,
    },
    label: 'Page head',
  }]

  for (const section of pageSections) {
    const symbol = symbolById.get(section.symbol)
    if (!symbol) throw new Error(`Missing block definition for section ${section.id}`)
    const target = 'section-' + section.id.split('-')[0]
    const fields = get_content_with_static({ component: section, symbol, loc: locale })
    const props = resolved ? { ...fields, ...resolved.props[section.id] }
      : collections.blockProps(symbol, fields, locale, record)
    if (resolved?.record) {
      if (Object.hasOwn(props, 'record')) throw new Error('“record” is reserved on Base Pages.')
      props.record = resolved.record
    }
    const scope = symbol.code.css ? section.id : undefined
    jobs.push({ target, component: { ...symbol.code, scope, data: props }, label: `Block "${symbol.name || symbol.id}"` })
    if (symbol.code.js && !preview) {
      hydration.push(
        `import(${scriptData('/' + blockModulePath(symbol, section))}).then(({default: App}) => {
          new App({target: document.getElementById(${scriptData(target)}), hydrate: true, props: ${scriptData(props)}});
        }).catch(console.error);`
      )
    }
  }
  jobs.push({ component: { html: global.map((code) => code.html?.below || '').join('\n'), data }, label: 'Page footer' })

  const rendered = await render.batch(jobs)
  rendered.forEach((result, index) => {
    if (result.head) head.push(result.head)
    if (result.css) styles.add(result.css)
    const { target } = jobs[index]
    body.push(target ? `<div class="section" id="${escape(target)}">${result.html}</div>` : result.html)
  })

  return `<!DOCTYPE html>
<html lang="${escape(locale)}"><head><meta name="generator" content="Primo" />
${head.join('\n')}<style>${[...styles].join('\n')}</style>
</head><body id="page">${body.join('\n')}
${hydration.length ? `<script type="module">${hydration.join('\n')}</script>` : ''}
</body></html>`
}

export async function buildSite(snapshot, origin, render, { maxBytes = 50 * 1024 * 1024 } = {}) {
  const { site, pages, sections, symbols } = snapshot
  const collections = collectionContext(snapshot)
  const pageById = new Map(pages.map((page) => [page.id, page]))
  const symbolById = new Map(symbols.map((symbol) => [symbol.id, symbol]))
  const sectionsByPage = new Map()
  for (const section of sections) {
    if (!sectionsByPage.has(section.page)) sectionsByPage.set(section.page, [])
    sectionsByPage.get(section.page).push(section)
  }
  const files = new Map()
  let bytes = 0

  function add(path, content) {
    if (files.has(path)) throw new Error(`Multiple pages resolve to "${path}"`)
    bytes += new TextEncoder().encode(content).byteLength
    if (bytes > maxBytes) throw new Error(`Site bundle exceeded its ${maxBytes}-byte limit`)
    files.set(path, { path, content })
  }

  const routes = new Map()
  function route(path, page, locale, record) {
    if (path === 'edit/index.html') throw new Error('The route /edit/ is reserved for Primo.')
    if (routes.has(path)) {
      const previous = routes.get(path)
      throw new Error('Multiple pages resolve to "' + path + '": ' + (previous.record?.name ?? previous.page.url)
        + ' and ' + (record?.name ?? page.url))
    }
    routes.set(path, { page, locale, record })
  }
  for (const page of pages) {
    const rule = collections.templates.get(page.id)
    if (rule) {
      for (const record of collections.records.get(rule.base) ?? []) {
        for (const locale of collections.locales(record)) {
          const url = collections.url(record, locale)
          if (!url) throw new Error('Record "' + record.name + '" needs a valid slug for Base Page "' + page.url + '"')
          route(url.slice(1) + 'index.html', page, locale, record)
        }
      }
    } else {
      for (const locale of Object.keys(page.content || {})) route(pagePath(page, locale, pageById), page, locale)
    }
  }
  for (const [path, { page, locale, record }] of routes) {
    const pageData = { site, pageSections: sectionsByPage.get(page.id) || [], symbolById, collections }
    try {
      add(path, await renderPage(pageData, page, locale, render, { record }))
    } catch (error) {
      throw new Error('Page "' + (record?.name ?? page.url) + '" (' + locale + '): ' + error.message)
    }
  }

  async function buildBlockModule(symbol, section) {
    const fields = get_content_with_static({ component: {}, symbol, loc: 'en' })
    if (templateSymbols.has(symbol.id) && !Object.hasOwn(fields, 'record')) fields.record = null
    try {
      const { js } = await render({ ...symbol.code, scope: section?.id, data: fields }, { buildStatic: false })
      add(blockModulePath(symbol, section), js)
    } catch (error) {
      throw new Error(`Block "${symbol.name || symbol.id}": ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
  }

  const templateSymbols = new Set(sections.filter(({ page }) => collections.templates.has(page)).map(({ symbol }) => symbol))
  const interactive = new Map(symbols.filter(({ code }) => code?.js).map((symbol) => [symbol.id, symbol]))
  for (const symbol of interactive.values()) await buildBlockModule(symbol)
  for (const section of sections) {
    const symbol = interactive.get(section.symbol)
    if (symbol?.code.css && Object.keys(pageById.get(section.page)?.content || {}).length) {
      await buildBlockModule(symbol, section)
    }
  }

  const hasBases = Boolean(snapshot.bases?.length)
  const published = [...collections.records.values()].flat()
  const publishedIds = new Set(published.map(({ id }) => id))
  const publicRecords = published.map((record) => ({ ...record, parent: publishedIds.has(record.parent) ? record.parent : null }))
  const publicContent = (value) => {
    if (!hasBases || !value || typeof value !== 'object') return value
    if (Array.isArray(value)) return value.map(publicContent)
    if ('scope' in value && Object.hasOwn(value, 'base') && value.scope === 'children'
      && value.parent !== 'current' && !publishedIds.has(value.parent)) return { ...value, parent: null }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, publicContent(item)]))
  }
  add('primo.json', JSON.stringify({
    version: hasBases ? 3 : 2,
    ...(hasBases ? { bases: snapshot.bases, base_pages: snapshot.base_pages, base_records: publicRecords } : {}),
    site,
    pages: pages.filter((page) => Object.hasOwn(page.content || {}, 'en')),
    sections: sections
      .filter((section) => Object.hasOwn(pageById.get(section.page)?.content || {}, 'en'))
      .map((section) => ({ ...section, content: publicContent(section.content), site: site.id })),
    symbols: symbols.map(({ index, ...symbol }) => ({ ...symbol,
      content: publicContent(symbol.content), fields: symbol.fields.map((field) => field.type === 'base-records'
        ? { ...field, default: publicContent(field.default) } : field),
    })),
  }))
  const editor = escape(new URL('/' + encodeURIComponent(site.url), origin).href)
  add('edit/index.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${editor}"><title>Edit site</title></head><body><a href="${editor}">Open in Primo</a></body></html>`)
  add('robots.txt', 'User-agent: *')
  return [...files.values()]
}

export function prepareCollectionPreview(snapshot, page, locale, record, results) {
  const collections = collectionContext(snapshot)
  const recordContext = record ? collections.project(record, locale) : null
  const sections = snapshot.sections.filter((section) => section.page === page.id)
  const bySymbol = new Map(snapshot.symbols.map((symbol) => [symbol.id, symbol]))
  const symbolIds = new Set(sections.map((section) => section.symbol))
  const props = Object.fromEntries(sections.flatMap((section) => {
    const symbol = bySymbol.get(section.symbol)
    if (!symbol) return []
    const fields = symbol.fields.filter((field) => field.type === 'base-records')
    if (!fields.length) return []
    const data = get_content_with_static({ component: section, symbol, loc: locale })
    return [[section.id, Object.fromEntries(fields.map((field) => [
      field.key, results ? (results[section.id]?.[field.key] ?? []).map((row) => collections.project(row, locale))
        : collections.query(data[field.key], locale, record),
    ]))]]
  }))
  return {
    site: snapshot.site, pages: [page], sections,
    symbols: snapshot.symbols.filter((symbol) => symbolIds.has(symbol.id)),
    collection_preview: { record: recordContext, props },
  }
}
