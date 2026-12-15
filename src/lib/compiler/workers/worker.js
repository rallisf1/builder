import { rollup } from '@rollup/browser'
import { compileBlocks } from '../compile.js'

self.addEventListener('message', async ({ data }) => {
  if (!Array.isArray(data) || data.length !== 2) return
  const [id, request] = data
  try {
    const result = await compileBlocks(request, { rollup })
    self.postMessage([id, null, result])
  } catch (error) {
    self.postMessage([id, { message: error instanceof Error ? error.message : String(error) }])
  }
})
