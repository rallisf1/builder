import _ from 'lodash-es'
import { createStack } from '../../libraries/svelte-undo';
import site from './site'
import pages from './pages'
import sections from './sections'
import symbols from './symbols'

export default {
  site, 
  pages, 
  sections,
  symbols
}

const initial = { doing: () => {}, undoing: () => {} }
export const timeline = createStack(initial)
let active_site
let scope = 0
let pending = Promise.resolve()

export function set_editor_site(site) {
  if (site === active_site) return
  active_site = site
  scope++
  timeline.set(initial)
}

export function run_editor_change(operation) {
  const submitted_scope = scope
  const is_current = () => submitted_scope === scope
  const result = pending.then(() => {
    if (!is_current()) throw new Error('You switched sites before the edit could be saved')
    return operation(is_current)
  })
  pending = result.then(() => {}, () => {})
  return result
}

/** @param {{ doing: () => Promise<void>, undoing: () => Promise<void> }} functions */
export async function update_timeline({ doing, undoing }) {
  await run_editor_change(async (is_current) => {
    await doing()
    if (is_current()) timeline.push({ doing, undoing })
  })
}
