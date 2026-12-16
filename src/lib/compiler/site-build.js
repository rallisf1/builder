import { get_content_with_static } from '../field-content.js'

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
  return renderPage({ site, pageSections, symbolById }, page, locale, render, options)
}

async function renderPage({ site, pageSections, symbolById }, page, locale, render, { preview = false } = {}) {
  const data = { ...site.content?.[locale], ...page.content?.[locale] }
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
    const props = get_content_with_static({ component: section, symbol, loc: locale })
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

  for (const page of pages) {
    const pageData = { site, pageSections: sectionsByPage.get(page.id) || [], symbolById }
    for (const locale of Object.keys(page.content || {})) {
      try {
        add(pagePath(page, locale, pageById), await renderPage(pageData, page, locale, render))
      } catch (error) {
        throw new Error(`Page "${page.url}" (${locale}): ${error instanceof Error ? error.message : String(error)}`, { cause: error })
      }
    }
  }

  async function buildBlockModule(symbol, section) {
    const fields = get_content_with_static({ component: {}, symbol, loc: 'en' })
    try {
      const { js } = await render({ ...symbol.code, scope: section?.id, data: fields }, { buildStatic: false })
      add(blockModulePath(symbol, section), js)
    } catch (error) {
      throw new Error(`Block "${symbol.name || symbol.id}": ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
  }

  const interactive = new Map(symbols.filter(({ code }) => code?.js).map((symbol) => [symbol.id, symbol]))
  for (const symbol of interactive.values()) await buildBlockModule(symbol)
  for (const section of sections) {
    const symbol = interactive.get(section.symbol)
    if (symbol?.code.css && Object.keys(pageById.get(section.page)?.content || {}).length) {
      await buildBlockModule(symbol, section)
    }
  }

  add('primo.json', JSON.stringify({
    version: 2,
    site,
    pages: pages.filter((page) => Object.hasOwn(page.content || {}, 'en')),
    sections: sections
      .filter((section) => Object.hasOwn(pageById.get(section.page)?.content || {}, 'en'))
      .map((section) => ({ ...section, site: site.id })),
    symbols: symbols.map(({ index, ...symbol }) => symbol),
  }))
  const editor = escape(new URL('/' + encodeURIComponent(site.url), origin).href)
  add('edit/index.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${editor}"><title>Edit site</title></head><body><a href="${editor}">Open in Primo</a></body></html>`)
  add('robots.txt', 'User-agent: *')
  return [...files.values()]
}
