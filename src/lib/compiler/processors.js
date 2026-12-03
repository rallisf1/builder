import PromiseWorker from 'promise-worker'
import BlockWorker from './workers/worker.js?worker'
import CssWorker from './workers/postcss.worker.js?worker'
import { buildSite, componentProps } from './compile.js'

const blocks = new PromiseWorker(new BlockWorker())
const styles = new PromiseWorker(new CssWorker())

export async function html({ component, buildStatic = true, format = 'esm', hydrated = false }) {
  try {
    const output = await blocks.postMessage({ component, buildStatic, format, hydrated })
    if (!buildStatic) return { js: output.dom }
    const url = URL.createObjectURL(new Blob([output.ssr], { type: 'text/javascript' }))
    try {
      const { renderBlock } = await import(/* @vite-ignore */ url)
      const { head, body } = await renderBlock(componentProps(component))
      return { head, html: body, css: output.css, js: output.dom }
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch (error) {
    return { error: error.message }
  }
}

export async function css(raw) {
  const result = await styles.postMessage({ css: raw })
  return result?.message ? { error: result.message } : { css: result }
}

export async function buildSiteZip(snapshot, origin) {
  async function style(raw) {
    const result = await css(raw)
    if (result.error) throw new Error(result.error)
    return result.css || ''
  }

  async function render(component, options = {}) {
    const result = await html({ ...options, component: { ...component, css: await style(component.css || '') } })
    if (result.error) throw new Error(result.error)
    return result
  }

  render.style = style
  render.batch = async (jobs) => {
    const results = []
    for (const { component, label } of jobs) {
      try {
        results.push(await render(component))
      } catch (error) {
        throw new Error(`${label}: ${error.message}`, { cause: error })
      }
    }
    return results
  }

  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const { path, content } of await buildSite(snapshot, origin, render)) zip.file(path, content)
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
