import PromiseWorker from 'promise-worker'
import BlockWorker from './workers/worker.js?worker'
import CssWorker from './workers/postcss.worker.js?worker'
import { componentProps } from './compile.js'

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
