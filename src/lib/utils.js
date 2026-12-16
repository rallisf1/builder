import _, { capitalize as _capitalize } from "lodash-es";
import { processors } from './component'
import Showdown from 'showdown'
import showdownHighlight from 'showdown-highlight'

function limitedCache(limit) {
  const values = new Map()
  return {
    get(key) {
      const value = values.get(key)
      if (value !== undefined) {
        values.delete(key)
        values.set(key, value)
      }
      return value
    },
    set(key, value) {
      values.delete(key)
      values.set(key, value)
      if (values.size > limit) values.delete(values.keys().next().value)
    }
  }
}

const componentsCache = limitedCache(128)
export async function processCode({ component, buildStatic = true, format = 'esm', locale = 'en', hydrated = true, ignoreCachedData = false }) {
  const css = component.css ? await processCSS(component.css) : ''
  const input = Array.isArray(component) ? component : { ...component, css }
  const cacheKey = ignoreCachedData ? null : JSON.stringify([input, buildStatic, format, locale, hydrated])
  const cached = cacheKey === null ? undefined : componentsCache.get(cacheKey)
  if (cached) return cached

  const result = await processors.html({ component: input, buildStatic, format, locale, hydrated })
  if (cacheKey !== null && !result.error) componentsCache.set(cacheKey, result)
  return result
}

const cssCache = limitedCache(128)
export async function processCSS(raw) {
  const cached = cssCache.get(raw)
  if (cached !== undefined) return cached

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

const converter = new Showdown.Converter({ extensions: [showdownHighlight()] })

export async function convert_html_to_markdown(html) {
  return converter.makeMarkdown(html)
}

export function render_markdown(markdown) {
  return converter.makeHtml(markdown)
}

export async function convert_markdown_to_html(markdown) {
  return render_markdown(markdown)
}
