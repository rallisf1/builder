<script context="module">
	import { writable, get } from 'svelte/store'

	const leftPaneSize = writable(get(onMobile) ? '100%' : '50%')
	const rightPaneSize = writable('50%')
	const topPaneSize = writable(get(onMobile) ? '100%' : '50%')
	const bottomPaneSize = writable('50%')
	const orientation = writable('horizontal')
	const activeTab = writable('code')
</script>

<script>
	import _, { cloneDeep, find, chain as _chain } from 'lodash-es'
	import HSplitPane from '../PageEditor/HSplitPane.svelte'
	import { getEmptyValue } from '../../../utils'
	import ModalHeader from '../ModalHeader.svelte'
	import { Tabs, Card } from '../../../components/misc'
	import FullCodeEditor from '../PageEditor/FullCodeEditor.svelte'
	import { CodePreview } from '../../../components/misc'
	import GenericFields from '../../../components/GenericFields.svelte'
	import { autoRefresh } from '../../../components/misc/CodePreview.svelte'
	import { buildStaticPage } from '../../../stores/helpers'
	import { locale, writingDirection, onMobile } from '../../../stores/app/misc'
	import { modal } from '../../../stores/app'
	import { active_site } from '../../../stores/actions'
	import site, {
		content as site_content,
		fields as site_fields
	} from '../../../stores/data/site'
	import { showingIDE } from '../../../stores/app'
	import { tick } from 'svelte'

	const original = cloneDeep($site)
	let local_content = cloneDeep($site_content)
	let local_fields = cloneDeep($site_fields).map((field) => ({
		...field,
		value: local_content[$locale][field.key]
	}))

	// switch to dev mode if no fields exist
	if (local_fields.length === 0) {
		$showingIDE = true
	}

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

	// component data w/ page/site data included (for compilation)
	$: data = {
		// ...getPageData({ loc: $locale }),
		...local_content[$locale]
	}

	$: setupComponent($locale) // swap content out of on-screen fields
	function setupComponent(loc) {
		fields = getFieldValues(fields, loc)
	}

	// hydrate fields with content (placeholder if passed component is a Symbol)
	function getFieldValues(fields, loc) {
		return fields.map((field) => {
			const field_value = local_content[loc]?.[field.key]
			const value = field_value !== undefined ? field_value : getCachedPlaceholder(field)
			return {
				...field,
				value
			}
		})
	}

	// Ensure all content keys match field keys
	$: syncFieldKeys(fields)
	// $: syncLocales($content)

	function syncLocales(content) {
		// runs when adding new locale from ComponentEditor
		Object.keys(content).forEach((loc) => {
			if (!local_content[loc]) {
				local_content = {
					...local_content,
					[loc]: local_content['en']
				}
			}
		})
	}

	function syncFieldKeys(fields) {
		removeNonexistantKeys() // delete keys from content that do not appear in fields
		addMissingKeys() // add keys that do appear in fields

		function addMissingKeys() {
			let updatedContent = cloneDeep(local_content)
			fields.forEach((field) => {
				if (local_content[$locale][field.key] === undefined) {
					Object.keys(local_content).forEach((loc) => {
						updatedContent[loc][field.key] = getEmptyValue(field)
					})
				}
			})
			local_content = updatedContent
		}

		// Remove content when field deleted
		function removeNonexistantKeys() {
			let updatedContent = cloneDeep(local_content)
			Object.keys(local_content[$locale]).forEach((key) => {
				if (!find(fields, ['key', key])) {
					Object.keys(local_content).forEach((loc) => {
						delete updatedContent[loc][key]
					})
				}
			})
			local_content = updatedContent
			refreshPreview()
		}
	}

	function saveLocalContent() {
		// TODO
		// save field value to all locales where block is used
		// when block gets added to page, add static value as content to locale
		local_content = {
			...local_content,
			[$locale]: {
				...local_content[$locale],
				..._chain(fields).keyBy('key').mapValues('value').value()
			}
		}
	}

	let loading = false

	// bind raw code to code editor
	let rawHTML = original.code.html.head
	let rawCSS = original.code.css

	// changing code triggers compilation
	$: $autoRefresh &&
		compileComponentCode({
			html: rawHTML,
			css: rawCSS
		})

	// on-screen fields
	let fields = local_fields

	let preview = ''

	let compilationError // holds compilation error

	let saving = false
	let preview_revision = 0

	async function compileComponentCode({ html, css }) {
		const revision = ++preview_revision
		loading = true
		compilationError = undefined
		try {
			const result = await buildStaticPage({
				site: {
					...$site,
					code: {
						...original.code,
						css,
						html: { ...original.code.html, head: html }
					},
					content: local_content
				}
			})
			if (revision === preview_revision) preview = result?.html
		} catch (error) {
			if (revision === preview_revision) compilationError = error.message
		} finally {
			if (revision === preview_revision) loading = false
		}
	}

	const tabs = [
		{
			id: 'code',
			label: 'Code',
			icon: 'material-symbols:code'
		},
		{
			id: 'fields',
			label: 'Fields',
			icon: 'fluent:form-multiple-24-regular'
		}
	]

	async function refreshPreview() {
		await compileComponentCode({
			html: rawHTML,
			css: rawCSS
		})
	}

	async function saveComponent() {
		if (saving) return
		saving = true
		try {
			await tick()
			const Final = {
				code: {
					...original.code,
					css: rawCSS,
					html: { ...original.code.html, head: rawHTML }
				},
				content: cloneDeep(local_content),
				fields: cloneDeep(fields).map(({ value, ...field }) => field)
			}
			await active_site.update(Final, original)
			modal.hide()
		} catch (error) {
			window.alert(error.message)
		} finally {
			saving = false
		}
	}
</script>

<ModalHeader
	label="Site"
	warn={() => {
		// if (!isEqual(local_component, component)) {
		//   const proceed = window.confirm(
		//     'Undrafted changes will be lost. Continue?'
		//   )
		//   return proceed
		// } else return true
		return true
	}}
	button={{
		icon: 'material-symbols:save',
		label: 'Save',
		onclick: saveComponent,
		disabled: saving
	}}
>
	<div slot="title">
		<Tabs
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
			bind:active_tab_id={$activeTab}
		/>
	</div>
</ModalHeader>

<main class:showing-ide={$showingIDE} class:showing-cms={!$showingIDE}>
	<HSplitPane
		orientation={$orientation}
		bind:leftPaneSize={$leftPaneSize}
		bind:rightPaneSize={$rightPaneSize}
		bind:topPaneSize={$topPaneSize}
		bind:bottomPaneSize={$bottomPaneSize}
		hideRightPanel={$onMobile}
		hideLeftOverflow={$showingIDE && $activeTab === 0}
	>
		<div slot="left" lang={$locale} dir={$writingDirection}>
			{#if $activeTab === 'code'}
				<FullCodeEditor
					bind:html={rawHTML}
					bind:css={rawCSS}
					{data}
					on:save={saveComponent}
					on:refresh={refreshPreview}
				/>
			{:else if $activeTab === 'fields'}
				<GenericFields
					bind:fields
					on:input={() => {
						refreshPreview()
						saveLocalContent()
					}}
					on:delete={async () => {
						await tick() // wait for fields to update
						saveLocalContent()
						refreshPreview()
					}}
					showCode={true}
				/>
			{:else if $activeTab === 'content'}
				<GenericFields
					bind:fields
					on:save={saveComponent}
					on:input={() => {
						fields = fields.filter(Boolean) // to trigger setting `data`
						saveLocalContent()
					}}
					showCode={false}
				/>
			{/if}
		</div>
		<div slot="right">
			<CodePreview
				bind:orientation={$orientation}
				view="small"
				{loading}
				{preview}
				error={compilationError}
			/>
		</div>
	</HSplitPane>
</main>

<style lang="postcss">
	main {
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
