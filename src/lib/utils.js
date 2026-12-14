import _, { capitalize as _capitalize } from "lodash-es";
import { processors } from './component'

const componentsCache = new Map();
export async function processCode({ component, buildStatic = true, format = 'esm', locale = 'en', hydrated = true, ignoreCachedData = false }) {
  let css = ''
  if (component.css) {
    css = await processCSS(component.css || '')
  }

  const cacheKey = ignoreCachedData ? JSON.stringify({
    component: Array.isArray(component) ? component.map(c => ({ html: c.html, css: c.css, head: c.head, scope: c.scope })) : {
      head: component.head,
      html: component.html,
      css: component.css,
      scope: component.scope
    },
  }) : JSON.stringify({
    component,
    format,
    buildStatic,
    hydrated
  })

  if (componentsCache.has(cacheKey)) {
    return componentsCache.get(cacheKey)
  }

  const res = await processors.html({
    component: Array.isArray(component) ? component : {
      ...component,
      css
    }, buildStatic, format, locale, hydrated
  })

  if (!res.error) componentsCache.set(cacheKey, res)

  return res
}

const cssCache = new Map();
export async function processCSS(raw) {
  if (cssCache.has(raw)) {
    return cssCache.get(raw)
  }

  const res = await processors.css(raw) || {}
  if (!res) {
    return ''
  } else if (res.error) {
    console.log('CSS Error:', res.error)
    return raw
  } else if (res.css) {
    cssCache.set(raw, res.css)
    return res.css
  }
}

// Lets us debounce from reactive statements
export function createDebouncer(time) {
  return _.debounce((val) => {
    const [fn, arg] = val;
    fn(arg);
  }, time);
}

export function wrapInStyleTags(css, id) {
  return `<style type="text/css" ${id ? `id = "${id}"` : ""}>${css}</style>`;
}

export { getEmptyValue } from './field-content.js'

let converter, showdown, showdown_highlight
export async function convert_html_to_markdown(html) {
  if (converter) {
    return converter.makeMarkdown(html)
  } else {
    const modules = await Promise.all([import('showdown'), import('showdown-highlight')])
    showdown = modules[0].default
    showdown_highlight = modules[1].default
    converter = new showdown.Converter({
      extensions: [showdown_highlight()]
    })
    return converter.makeMarkdown(html)
  }
}

export async function convert_markdown_to_html(markdown) {
  if (converter) {
    return converter.makeHtml(markdown)
  } else {
    const modules = await Promise.all([import('showdown'), import('showdown-highlight')])
    showdown = modules[0].default
    showdown_highlight = modules[1].default
    converter = new showdown.Converter({
      extensions: [showdown_highlight()]
    })
    return converter.makeHtml(markdown)
  }
}
