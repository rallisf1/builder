<script context="module">
	import { writable, get } from 'svelte/store'

	const leftPaneSize = writable(get(onMobile) ? '100%' : '50%')
	const rightPaneSize = writable('50%')
	const topPaneSize = writable(get(onMobile) ? '100%' : '50%')
	const bottomPaneSize = writable('50%')
	const orientation = writable('horizontal')
	const activeTab = writable(0)
</script>

<script>
	import { setContext } from 'svelte'
	import _, { cloneDeep, find, chain as _chain } from 'lodash-es'
	import HSplitPane from './HSplitPane.svelte'
	import { Tabs } from '../../../components/misc'

	import { getEmptyValue } from '../../../utils'
	import ModalHeader from '../ModalHeader.svelte'
	import FullCodeEditor from './FullCodeEditor.svelte'
	import { CodePreview } from '../../../components/misc'
	import GenericFields from '../../../components/GenericFields.svelte'
	import { autoRefresh } from '../../../components/misc/CodePreview.svelte'

	import { processCode, processCSS, wrapInStyleTags } from '../../../utils'
	import { previewCollectionProps } from '$lib/collections.js'
	import { readable } from 'svelte/store'
	import { getContext as collectionContext } from 'svelte'
	const collectionPreview = collectionContext('primo:collection-preview') ?? readable(null)
	import { locale, onMobile, userRole } from '../../../stores/app/misc'

	import symbols from '../../../stores/data/symbols'
	import * as actions from '../../../stores/actions'
	import { content, code as siteCode } from '../../../stores/data/site'
	import { code as pageCode } from '../../../stores/app/activePage'
	import { showingIDE } from '../../../stores/app'
	import { getPageData } from '../../../stores/helpers'
	import { tick } from 'svelte'

	/** @type {import('$lib').Section} */
	export let component
	export let tab = 'code'

	export let header = {
		label: 'Create Component',
		icon: 'fas fa-code',
		button: {
			icon: 'fas fa-plus',
			label: 'Add to page',
			onclick: (component) => {
				console.warn('Component not going anywhere', component)
			}
		}
	}

	// Show Static Field toggle within Field Item
	setContext('show_static_field', true)

	const placeholders = new Map()
	function getCachedPlaceholder(field) {
		const key = JSON.stringify(field)
		if (placeholders.has(key)) {
			return placeholders.get(key)
		} else {
			const val = getEmptyValue(field)
			placeholders.set(key, val)
			return val
		}
	}

	const original_component = cloneDeep(component)
	const symbol = cloneDeep($symbols.find((s) => s.id === component.symbol))

	let local_code = cloneDeep(symbol.code)

	// on-screen fields w/ values included
	let fields = cloneDeep(symbol.fields)

	// local copy of component content to modify & save
	let local_content = get_local_content()
	function get_local_content() {
		const locales = new Set([$locale, ...Object.keys($content), ...Object.keys(component.content || {}), ...Object.keys(symbol.content || {})])
		return Object.fromEntries([...locales].map((loc) => [loc, get_locale_content(loc)]))
	}

	function get_locale_content(loc) {
		return Object.fromEntries(symbol.fields.map((field) => {
			const source = field.is_static ? symbol.content : component.content
			const value = source?.[loc]?.[field.key]
			return [field.key, cloneDeep(value === undefined ? symbol.content?.[loc]?.[field.key] : value)]
		}))
	}

	// component data for compiling
	$: data = previewCollectionProps(fields, { ...getPageData({ loc: $locale }), ...local_content[$locale] }, $collectionPreview, component.id)

	// swap content out of on-screen fields when locale changes
	$: setupComponent($locale)
	function setupComponent(loc) {
		fields = getFieldValues(fields, loc)

		// hydrate fields with content
		function getFieldValues(fields, loc) {
			return fields.map((field) => {
				const field_value = local_content[loc]?.[field.key]
				const value = field_value !== undefined ? field_value : getCachedPlaceholder(field)
				return {
					...field,
					value: cloneDeep(value)
				}
			})
		}
	}

	// Ensure all content keys match field keys
	$: syncFieldKeys(fields)
	$: syncLocales($content)

	async function syncFieldKeys(fields) {
		const updated_local_content = _.cloneDeep(local_content)
		removeNonexistantKeys() // delete keys from content that do not appear in fields
		addMissingKeys() // add keys that do appear in fields
		local_content = updated_local_content

		// Remove content when field deleted
		function removeNonexistantKeys() {
			for (const values of Object.values(updated_local_content)) {
				for (const key of Object.keys(values)) {
					if (!find(fields, ['key', key])) delete values[key]
				}
			}
		}

		function addMissingKeys() {
			fields.forEach((field) => {
				for (const values of Object.values(updated_local_content)) {
					if (values[field.key] === undefined) values[field.key] = getEmptyValue(field)
				}
			})
		}
	}

	function syncLocales(content) {
		// runs when adding new locale from ComponentEditor
		Object.keys(content).forEach((loc) => {
			if (!local_content[loc]) {
				local_content = {
					...local_content,
					[loc]: get_locale_content(loc)
				}
			}
		})
	}

	function save_local_content() {
		local_content = {
			...local_content,
			[$locale]: {
				...local_content[$locale],
				...cloneDeep(_chain(fields).keyBy('key').mapValues('value').value())
			}
		}
	}

	let loading = false

	// raw code bound to code editor
	let raw_html = local_code.html
	let raw_css = local_code.css
	let raw_js = local_code.js

	// changing codes triggers compilation
	$: $autoRefresh &&
		compile_component_code({
			html: raw_html,
			css: raw_css,
			js: raw_js
		})

	let componentApp // holds compiled component
	let compilationError // holds compilation error

	$: compilationError && data && refresh_preview() // recompile when there's a compilation error & data changes

	let disable_save = false
	async function compile_component_code({ html, css, js }) {
		disable_save = true
		loading = true

		await compile()
		disable_save = compilationError
		await setTimeout(() => {
			loading = false
		}, 200)

		async function compile() {
			const parentCSS = await processCSS($siteCode.css + $pageCode.css)
			const res = await processCode({
				component: {
					html: `
      <svelte:head>
        ${$siteCode.html.head}
        ${$pageCode.html.head}
        ${wrapInStyleTags(parentCSS, 'parent-styles')}
      </svelte:head>
      ${html}
      ${$pageCode.html.below}
      ${$siteCode.html.below}
      `,
					css,
					js,
					data
				},
				buildStatic: false
			})
			compilationError = res.error
			componentApp = res.js
			local_code = {
				html,
				css,
				js
			}
		}
	}

	let previewUpToDate = false
	$: raw_html, raw_css, raw_js, (previewUpToDate = false) // reset when code changes

	async function refresh_preview() {
		await compile_component_code({
			html: raw_html,
			css: raw_css,
			js: raw_js
		})
		previewUpToDate = true
	}

	async function save_component() {
		if (!previewUpToDate) {
			await refresh_preview()
		}

		if (!disable_save) {
			disable_save = true
			try {
				await actions.update_section_content(original_component, local_content, $userRole === 'DEV' ? {
					code: local_code,
					fields: fields.map(({ value, ...field }) => field)
				} : {}, symbol)
			} catch (error) {
				window.alert(error.message)
				return
			} finally {
				disable_save = false
			}
			header.button.onclick()
		}
	}
</script>

{#if $userRole === 'DEV'}
	<ModalHeader
		{...header}
		warn={() => {
			const component_changed = true
			// !isEqual(local_content, get_local_content()) || !isEqual(local_code, symbol.code)
			if (component_changed) {
				const proceed = window.confirm('Undrafted changes will be lost. Continue?')
				return proceed
			} else return true
		}}
		button={{
			...header.button,
			onclick: save_component,
			icon: 'material-symbols:save',
			disabled: disable_save
		}}
	>
		<div class="tabs" slot="title">
			<Tabs
				active_tab_id={tab}
				on:switch={({ detail: active }) => {
					tab = active
				}}
				tabs={[
					{
						id: 'content',
						label: 'Content',
						icon: 'uil:edit'
					},
					{
						id: 'fields',
						label: 'Fields',
						icon: 'fluent:form-multiple-24-regular'
					},
					{
						id: 'code',
						label: 'Code',
						icon: 'gravity-ui:code'
					}
				]}
			/>
		</div>
	</ModalHeader>
{:else}
	<ModalHeader
		{...header}
		warn={() => {
			const component_changed = true
			// !isEqual(local_content, get_local_content()) || !isEqual(local_code, symbol.code)
			if (component_changed) {
				const proceed = window.confirm('Undrafted changes will be lost. Continue?')
				return proceed
			} else return true
		}}
		title="Edit {component.symbol.name || 'Block'}"
		button={{
			...header.button,
			onclick: save_component,
			icon: 'material-symbols:save',
			disabled: disable_save
		}}
	/>
{/if}

<main class:showing-fields={tab === 'fields'} lang={$locale}>
	{#if tab === 'fields'}
		<GenericFields allowBaseRecords
			bind:fields
			on:input={() => {
				refresh_preview()
				save_local_content()
			}}
			on:delete={async () => {
				await tick() // wait for fields to update
				save_local_content()
				refresh_preview()
			}}
			showCode={true}
		/>
	{:else}
		<HSplitPane
			orientation={$orientation}
			bind:leftPaneSize={$leftPaneSize}
			bind:rightPaneSize={$rightPaneSize}
			bind:topPaneSize={$topPaneSize}
			bind:bottomPaneSize={$bottomPaneSize}
			hideRightPanel={$onMobile}
			hideLeftOverflow={$showingIDE && $activeTab === 0}
		>
			<div slot="left" style="display: flex; flex-direction: column">
				{#if tab === 'content'}
					<GenericFields allowBaseRecords
						bind:fields
						on:save={save_component}
						on:input={() => {
							fields = fields.filter(Boolean) // to trigger setting `data`
							save_local_content()
						}}
						showCode={false}
					/>
				{:else if tab === 'code'}
					<FullCodeEditor
						bind:html={raw_html}
						bind:css={raw_css}
						bind:js={raw_js}
						{data}
						on:save={save_component}
						on:refresh={refresh_preview}
					/>
				{/if}
			</div>
			<div slot="right">
				<CodePreview
					bind:orientation={$orientation}
					view="small"
					{loading}
					{componentApp}
					{data}
					error={compilationError}
				/>
			</div>
		</HSplitPane>
	{/if}
</main>

<style lang="postcss">
	main {
		width: 100%;
		display: flex; /* to help w/ positioning child items in code view */
		background: var(--primo-color-black);
		color: var(--color-gray-2);
		padding: 0 0.5rem;
		flex: 1;
		overflow: hidden;

		--PrimaryButton-bg: var(--color-gray-8);
		--PrimaryButton-bg-hover: var(--color-gray-9);
	}

	[slot='right'] {
		width: 100%;
	}

	:global(.showing-cms [slot='left']) {
		height: 100% !important;
	}

	:global(.showing-cms .wrapper.vertical) {
		height: 100% !important;
	}

	[slot='left'] {
		/* height: calc(100% - 45px); */
		height: 100%;

		display: flex;
		flex-direction: column;
	}
</style>
