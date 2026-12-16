import { cloneDeep } from 'lodash-es'
import _ from 'lodash-es'
import { get } from 'svelte/store'
import { goto } from '$app/navigation'
import * as activePage from './app/activePage'
import { id as activePageID } from './app/activePage'
import { locale } from './app/misc'
import stores, { run_editor_change, set_editor_site, update_timeline } from './data'
import { update as update_site, content as site_content, site } from './data/site'
import { timeline } from './data'
import { buildStaticPage } from './helpers'
import { dataChanged, storageChanged } from '$lib/database'
import { swap_array_item_index } from '$lib/utilities'
import { createUUID } from '../utilities'
import { Page } from '../const'

/**
 * Hydrates the active site, page, section, and symbol stores for th editor
 * @param {import('$lib').Site_Data} data - Combined data object from the server
 */
export async function hydrate_active_data(data) {
	set_editor_site(data.site.id)
	stores.pages.set(data.pages)
	stores.symbols.set(data.symbols)
	update_site({ ...data.site, active_deployment: data.site.active_deployment ?? null })
}

async function change_history(direction) {
	try {
		await run_editor_change(async (is_current) => {
			const { current, first } = get(timeline)
			const change = direction === 'undo' ? (!first && current) : timeline.peekRedo()
			if (!change) return
			await (direction === 'undo' ? change.undoing() : change.doing())
			if (is_current()) timeline[direction]()
		})
	} catch (error) {
		window.alert(error.message)
	}
}

export const undo_change = () => change_history('undo')
export const redo_change = () => change_history('redo')

const ids = (rows) => rows.map(({ id }) => id)

async function save_draft(table, id, expected, draft) {
	const original = Object.fromEntries(Object.keys(draft).map((key) => [key, expected[key] ?? null]))
	const saved = await dataChanged({
		table, action: 'save_editor_record', id,
		data: { target: table, record_id: id, original, draft }
	})
	return saved || { ...draft, id }
}

function update_row(store, saved) {
	store.update((items) => items.map((item) => item.id === saved.id ? { ...item, ...saved } : item))
}

async function change_blocks(original, updated, { added, removed, imported_symbol } = {}) {
	const page_id = get(activePageID)
	const site_id = get(site).id
	async function persist(before, after, insert, remove, import_symbol, remove_symbol) {
		const saved = await dataChanged({
			table: 'sections', action: 'edit_page_blocks',
			data: {
				page_id, expected_order: ids(before), new_order: ids(after),
				added: insert ?? null, removed: remove ?? null,
				imported_symbol: import_symbol ?? null, remove_symbol: remove_symbol ?? null
			}
		})
		if (get(site).id !== site_id) return
		if (import_symbol) stores.symbols.update((items) =>
			[...items, import_symbol].sort((a, b) => a.index - b.index))
		if (remove_symbol) stores.symbols.update((items) => items.filter(({ id }) => id !== remove_symbol))
		if (get(activePageID) === page_id) {
			stores.sections.set(saved || after.map((block, index) => ({ ...block, index })))
			void update_page_preview()
		}
	}

	await update_timeline({
		doing: () => persist(original, updated, added, removed, imported_symbol),
		undoing: () => persist(updated, original, removed, added, undefined, imported_symbol?.id)
	})
}

function add_to_order(rows, row, position) {
	return [...rows.slice(0, position), row, ...rows.slice(position)]
}

export const symbols = {
	create: async (symbol, index = 0) => {
		const site_id = get(site).id
		const original = get(stores.symbols)
		for (const language of Object.keys(get(site_content))) {
			symbol.content[language] ??= cloneDeep(symbol.content.en || {})
		}
		const next = add_to_order(original, { ...symbol, index }, index)
		async function persist(before, after, inserted, removed) {
			const saved = await dataChanged({
				table: 'symbols', action: 'reorder_editor_symbols',
				data: {
					site_id, expected_order: ids(before), new_order: ids(after),
					added: inserted ?? null, removed: removed ?? null
				}
			})
			if (get(site).id === site_id) {
				stores.symbols.set(saved || after.map((item, index) => ({ ...item, index })))
			}
		}
		await update_timeline({
			doing: () => persist(original, next, { ...symbol, index }),
			undoing: () => persist(next, original, undefined, symbol.id)
		})
	},
	update: async (id, draft, baseline = get(stores.symbols).find((item) => item.id === id)) => {
		const site_id = get(site).id
		const original = cloneDeep(_.pick(baseline, Object.keys(draft)))
		async function persist(expected, values) {
			const saved = await save_draft('symbols', id, expected, values)
			if (get(site).id === site_id) update_row(stores.symbols, saved)
		}
		await update_timeline({
			doing: () => persist(original, draft),
			undoing: () => persist(draft, original)
		})
	},
	delete: async (symbol) => {
		const site_id = get(site).id
		const original = get(stores.sections).filter((section) => section.symbol === symbol.id)
		let deleted
		await update_timeline({
			doing: async () => {
				deleted = await dataChanged({
					table: 'symbols', action: 'remove_editor_symbol', data: { symbol_id: symbol.id }
				}) || { symbol, sections: original }
				if (get(site).id !== site_id) return
				stores.symbols.update((items) => items.filter(({ id }) => id !== symbol.id))
				stores.sections.update((items) => items.filter((section) => section.symbol !== symbol.id))
			},
			undoing: async () => {
				await dataChanged({
					table: 'symbols', action: 'restore_editor_symbol',
					data: { symbol_row: deleted.symbol, section_rows: deleted.sections }
				})
				if (get(site).id !== site_id) return
				stores.symbols.update((items) => [...items, deleted.symbol].sort((a, b) => a.index - b.index))
				const sections = deleted.sections.filter((section) => section.page === get(activePageID))
				stores.sections.update((items) => [...items, ...sections].sort((a, b) => a.index - b.index))
			}
		})
	},
	rearrange: async (updated) => {
		const site_id = get(site).id
		const original = get(stores.symbols)
		async function persist(before, after) {
			const saved = await dataChanged({
				table: 'symbols', action: 'reorder_editor_symbols',
				data: { site_id, expected_order: ids(before), new_order: ids(after) }
			})
			if (get(site).id === site_id) {
				stores.symbols.set(saved || after.map((item, index) => ({ ...item, index })))
			}
		}
		await update_timeline({
			doing: () => persist(original, updated),
			undoing: () => persist(updated, original)
		})
	}
}

export const active_site = {
	update: async (props, original = get(site)) => {
		await run_editor_change(async () => {
			if (get(site).id !== original.id) throw new Error('You switched sites before the edit could be saved')
			const saved = await save_draft('sites', original.id, original, props)
			if (get(site).id === original.id) update_site(saved)
		})
	}
}

export const active_page = {
	add_block: async (symbol, position) => {
		const original = get(stores.sections)
		const added = {
			id: createUUID(),
			page: get(activePageID),
			content: cloneDeep(symbol.content),
			symbol: symbol.id
		}
		await change_blocks(original, add_to_order(original, added, position), { added })
	},
	add_primo_block: async (symbol, position) => {
		const original = get(stores.sections)
		const imported_symbol = {
			id: createUUID(),
			name: symbol.name,
			index: get(stores.symbols).length,
			site: get(site).id,
			code: symbol.code,
			content: cloneDeep(symbol.content || {}),
			fields: symbol.fields
		}
		for (const language of Object.keys(get(site_content))) {
			imported_symbol.content[language] ??= cloneDeep(imported_symbol.content.en || {})
		}
		const added = {
			id: createUUID(),
			page: get(activePageID),
			content: cloneDeep(imported_symbol.content),
			symbol: imported_symbol.id
		}
		await change_blocks(original, add_to_order(original, added, position), { added, imported_symbol })
	},
	move_block: async (block, offset) => {
		const original = get(stores.sections)
		const from = original.findIndex(({ id }) => id === block.id)
		const to = from + offset
		if (from < 0 || !original[to] || from === to) return
		await change_blocks(original, swap_array_item_index(original, from, to))
	},
	duplicate_block: async (block_id) => {
		const original = get(stores.sections)
		const from = original.findIndex(({ id }) => id === block_id)
		if (from < 0) return
		const added = { ...cloneDeep(original[from]), id: createUUID() }
		await change_blocks(original, add_to_order(original, added, from + 1), { added })
	},
	delete_block: async (block_id) => {
		const original = get(stores.sections)
		const removed = original.find(({ id }) => id === block_id)
		if (!removed) return
		await change_blocks(original, original.filter(({ id }) => id !== block_id), { removed })
	},
	update: (obj, original = get(activePage.default)) => pages.update(original.id, obj, original)
}

export const pages = {
	/** @param {{ details: { id: string, name: string, url: string, parent: string | null}, source: string | null }} new_page */
	create: async ({ details, source = null }) => {
		const site_id = get(site).id
		const source_page = get(stores.pages).find(({ id }) => id === source) || Page()
		const new_page = { ...source_page, ...details, site: site_id, created_at: new Date().toISOString() }
		const source_sections = source ? await dataChanged({
			table: 'sections', action: 'select', match: { page: source }
		}) : []
		const new_sections = (source_sections || []).map((section) => ({
			...section, id: createUUID(), page: new_page.id
		}))
		if (get(site).id !== site_id) return
		await update_timeline({
			doing: async () => {
				await dataChanged({
					table: 'pages', action: 'restore_editor_pages',
					data: { page_rows: [new_page], section_rows: new_sections }
				})
				if (get(site).id === site_id) stores.pages.update((items) => [...items, new_page])
			},
			undoing: async () => {
				const deleted = await dataChanged({
					table: 'pages', action: 'remove_editor_pages', data: { page_id: new_page.id }
				})
				if (get(site).id !== site_id) return
				const removed = new Set(ids(deleted?.pages || [new_page]))
				stores.pages.update((items) => items.filter(({ id }) => !removed.has(id)))
				if (removed.has(get(activePageID))) await goto(`/${get(site).url}`)
			}
		})
	},
	delete: async (page_id) => {
		const site_id = get(site).id
		const original = get(stores.pages).filter(({ id, parent }) => id === page_id || parent === page_id)
		let deleted
		await update_timeline({
			doing: async () => {
				deleted = await dataChanged({ table: 'pages', action: 'remove_editor_pages', data: { page_id } })
					|| { pages: original, sections: [] }
				if (get(site).id !== site_id) return
				const removed = new Set(ids(deleted.pages))
				stores.pages.update((items) => items.filter(({ id }) => !removed.has(id)))
				if (removed.has(get(activePageID))) await goto(`/${get(site).url}`)
			},
			undoing: async () => {
				await dataChanged({
					table: 'pages', action: 'restore_editor_pages',
					data: { page_rows: deleted.pages, section_rows: deleted.sections }
				})
				if (get(site).id === site_id) stores.pages.update((items) => [...items, ...deleted.pages])
			}
		})
	},
	update: async (page_id, draft, baseline = get(stores.pages).find(({ id }) => id === page_id)) => {
		const site_id = get(site).id
		const original = cloneDeep(_.pick(baseline, Object.keys(draft)))
		async function persist(expected, values) {
			const saved = await save_draft('pages', page_id, expected, values)
			if (get(site).id !== site_id) return
			update_row(stores.pages, saved)
			if (get(activePageID) === page_id) {
				activePage.set(saved)
				void update_page_preview()
			}
		}
		await update_timeline({
			doing: () => persist(original, draft),
			undoing: () => persist(draft, original)
		})
	}
}

// Stored previews are generated only for the home page.
let preview_revision = 0
export async function update_page_preview(page = get(activePage.default)) {
	const revision = ++preview_revision
	const site_id = get(site).id
	if (page.url !== 'index') return
	try {
		const preview = await buildStaticPage({ page, no_js: true })
		if (revision !== preview_revision || get(site).id !== site_id || get(activePageID) !== page.id) return
		await storageChanged({
			bucket: 'sites',
			action: 'upload',
			key: `${site_id}/preview.html`,
			file: preview.html,
			options: { upsert: true }
		})
	} catch (error) {
		console.warn('Could not update the stored site preview', error)
	}
}

// Keep shared static values and per-instance values in their respective locale maps.
export async function update_section_content(section, draft, properties = {}, original_symbol) {
	const symbol = original_symbol || get(stores.symbols).find((item) => item.id === section.symbol)
	const site_id = get(site).id
	const previous_symbol = { content: cloneDeep(symbol.content) }
	const previous_section = { content: cloneDeep(section.content) }
	const next_symbol = { ...properties, content: cloneDeep(symbol.content || {}) }
	const next_section = { content: cloneDeep(section.content || {}) }
	const fields = new Map((properties.fields || symbol.fields).map((field) => [field.key, field]))

	for (const key of Object.keys(properties)) previous_symbol[key] = cloneDeep(symbol[key])
	for (const [loc, values] of Object.entries(draft)) {
		for (const [key, value] of Object.entries(values)) {
			const field = fields.get(key)
			if (!field || value === undefined) continue
			const target = field.is_static ? next_symbol.content : next_section.content
			const other = field.is_static ? next_section.content : next_symbol.content
			target[loc] = { ...target[loc], [key]: cloneDeep(value) }
			if (properties.fields && other[loc]) delete other[loc][key]
		}
	}
	if (properties.fields) {
		const removed = symbol.fields.filter((field) => !fields.has(field.key))
		for (const content of [next_symbol.content, next_section.content]) {
			for (const values of Object.values(content)) {
				for (const field of removed) delete values[field.key]
			}
		}
	}

	async function persist(expected_symbol, expected_section, updated_symbol, updated_section) {
		const saved = await dataChanged({
			table: 'sections',
			action: 'save_block',
			id: section.id,
			data: {
				block_id: section.id,
				expected_symbol_id: symbol.id,
				expected_symbol,
				expected_section,
				updated_symbol,
				updated_section
			}
		})
		if (get(site).id !== site_id) return
		update_row(stores.symbols, saved?.symbol || { ...updated_symbol, id: symbol.id })
		if (get(activePageID) === section.page) {
			update_row(stores.sections, saved?.section || { ...updated_section, id: section.id })
		}
	}

	await update_timeline({
		doing: () => persist(previous_symbol, previous_section, next_symbol, next_section),
		undoing: () => persist(next_symbol, next_section, previous_symbol, previous_section)
	})
	update_page_preview()
}

async function change_language(language, operation) {
	const site_id = get(site).id
	let change
	const before = new Map()
	const after = new Map()

	function hydrate_language(data, undo, first_save) {
		const change_content = (row) => {
			const content = { ...row.content }
			if (first_save) {
				before.set(row.id, content[language])
				after.set(row.id, operation === 'add' ? cloneDeep(content.en || {}) : undefined)
			}
			const value = (undo ? before : after).get(row.id)
			if (value === undefined) delete content[language]
			else content[language] = value
			return { ...row, content }
		}

		if (data) {
			update_site({ content: data.site.content })
			stores.pages.set(data.pages)
			stores.symbols.set(data.symbols)
			stores.sections.set(data.sections.filter(({ page }) => page === get(activePageID)))
		} else {
			update_site(change_content(get(site)))
			for (const store of [stores.pages, stores.symbols, stores.sections]) {
				store.update((items) => items.map(change_content))
			}
		}

		const current = get(stores.pages).find(({ id }) => id === get(activePageID))
		if (current) activePage.set(current)
		if (!Object.hasOwn(get(site_content), get(locale))) locale.set('en')
	}

	let applied = false
	async function persist(undo) {
		const result = await dataChanged({
			table: 'sites', action: 'change_site_language',
			data: {
				site_id, language, operation: applied ? 'restore' : operation,
				expected: (undo ? change?.after : change?.before) ?? null,
				replacement: (undo ? change?.before : change?.after) ?? null
			}
		})
		if (!applied) change = result
		if (get(site).id === site_id) hydrate_language(result?.data, undo, !applied)
		applied = true
	}

	await update_timeline({
		doing: () => persist(false),
		undoing: () => persist(true)
	})
}

export const add_language = (key) => change_language(key, 'add')
export const delete_language = (key) => change_language(key, 'remove')

export async function set_language(loc) {
	locale.set(loc)
}
