import { workerClient } from './worker-client.js'
import BlockWorker from './workers/worker.js?worker'
import CssWorker from './workers/postcss.worker.js?worker'
import { buildSite, cacheStyles, componentProps } from './compile.js'

const blocks = workerClient(() => new BlockWorker())
const styles = workerClient(() => new CssWorker())

export async function html({ component, buildStatic = true, format = 'esm', hydrated = false }) {
  try {
    const output = await blocks({ component, buildStatic, format, hydrated })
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
  try {
    const result = await styles({ css: raw })
    return result?.message ? { error: result.message } : { css: result }
  } catch (error) {
    return { error: error.message }
  }
}

export async function buildSiteZip(snapshot, origin) {
  const style = cacheStyles(async (raw) => {
    const result = await css(raw)
    if (result.error) throw new Error(result.error)
    return result.css || ''
  })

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
