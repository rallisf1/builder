<script>
	import { createEventDispatcher, getContext, onDestroy } from 'svelte'
	import Icon from '@iconify/svelte'
	import modal from '$lib/stores/app/modal'
	import { showingIDE, userRole } from '$lib/stores/app/misc'
	import MenuPopup from '$lib/components/MenuPopup.svelte'
	import IconButton from '$lib/components/IconButton.svelte'
	import { processCode } from '$lib/utils'
	import { previewCollectionProps } from '$lib/collections.js'
	import { readable } from 'svelte/store'
	const collectionPreview = getContext('primo:collection-preview') ?? readable(null)
	import { code as siteCode } from '$lib/stores/data/site'
	import { code as pageCode } from '$lib/stores/app/activePage'
	import { locale } from '$lib/stores/app/misc'
	import { click_to_copy } from '$lib/utilities'
	import { browser } from '$app/environment'
	import IFrame from '$lib/views/modal/ComponentLibrary/IFrame.svelte'
	const dispatch = createEventDispatcher()

	export let symbol
	export let controls_enabled = true
	export let header_hidden = false
	export let layoutLocked = false

	function edit_symbol_content(symbol) {
		$showingIDE = false
		modal.show(
			'SYMBOL_EDITOR',
			{
				tab: 'content',
				symbol,
				header: {
					title: `Edit ${symbol.name || 'Block'}`,
					icon: 'fas fa-check',
					button: {
						label: `Save Block`,
						icon: 'fas fa-check',
						onclick: () => {
							modal.hide()
						}
					}
				}
			},
			{
				showSwitch: true,
				disabledBgClose: true
			}
		)
	}

	function edit_symbol_code(symbol) {
		$showingIDE = true
		modal.show(
			'SYMBOL_EDITOR',
			{
				tab: 'code',
				symbol,
				header: {
					title: `Edit ${symbol.title || 'Block'}`,
					icon: 'fas fa-check',
					button: {
						label: `Save Block`,
						icon: 'fas fa-check',
						onclick: () => {
							modal.hide()
						}
					}
				}
			},
			{
				showSwitch: true,
				disabledBgClose: true
			}
		)
	}

	let name_el

	// move cursor to end of name
	$: if (name_el) {
		const range = document.createRange()
		const sel = window.getSelection()
		range.setStart(name_el, 1)
		range.collapse(true)

		sel?.removeAllRanges()
		sel?.addRange(range)
	}

	let renaming = false
	async function toggle_name_input() {
		renaming = !renaming
		// workaround for inability to see cursor when div empty
		if (symbol.name === '') {
			symbol.name = 'Block'
		}
	}


	let componentCode
	let component_error
	let previewRequest = 0
	let previewReady = false
	let nextPreview

	function watchPreview(node) {
		if (typeof IntersectionObserver === 'undefined') {
			previewReady = true
			return
		}
		const observer = new IntersectionObserver(([entry]) => {
			if (entry?.isIntersecting) {
				previewReady = true
				observer.disconnect()
			}
		}, { root: node.closest('.symbols'), rootMargin: '160px 0px' })
		observer.observe(node)
		return { destroy: () => observer.disconnect() }
	}

	onDestroy(() => { previewRequest++ })

	$: if (browser && previewReady) {
		compile_component_code(symbol, $locale, $siteCode.css + $pageCode.css, $collectionPreview)
	}
	$: if (!layoutLocked && nextPreview?.request === previewRequest) {
		component_error = nextPreview.result.error
		componentCode = component_error ? undefined : nextPreview.result
	}

	async function compile_component_code(symbol, language, parentCSS, context) {
		const request = ++previewRequest
		try {
			const result = await processCode({
				component: {
					...symbol.code,
					css: parentCSS + (symbol.code.css || ''),
					data: previewCollectionProps(symbol.fields, symbol.content?.[language] || symbol.content?.en || {}, context)
				},
				hydrated: false
			})
			if (request === previewRequest) nextPreview = { request, result }
		} catch (error) {
			if (request === previewRequest) nextPreview = { request, result: { error: error.message } }
		}
	}
</script>

<div class="sidebar-symbol">
	<header style:opacity={header_hidden ? 0 : 1}>
		{#if renaming}
			<!-- svelte-ignore a11y-autofocus -->
			<!-- svelte-ignore a11y-no-static-element-interactions -->
			<div
				bind:this={name_el}
				contenteditable
				autofocus
				class="name"
				on:blur={toggle_name_input}
				on:keydown={(e) => {
					if (e.code === 'Enter') {
						e.preventDefault()
						e.target.blur()
						dispatch('rename', e.target.textContent)
						renaming = false
					}
				}}
			>
				{symbol.name}
			</div>
		{:else}
			<div class="name">
				<h3>{symbol.name}</h3>
			</div>
		{/if}
		{#if controls_enabled}
			<div class="symbol-options">
				<IconButton
					icon="material-symbols:edit-square-outline-rounded"
					on:click={() => edit_symbol_content(symbol)}
				/>
				{#if $userRole === 'DEV'}
					<IconButton icon="material-symbols:code" on:click={() => edit_symbol_code(symbol)} />
				{/if}
				<MenuPopup
					icon="carbon:overflow-menu-vertical"
					options={[
						getContext('DEBUGGING')
							? {
									label: `${symbol.id.slice(0, 5)}...`,
									icon: 'ph:copy-duotone',
									on_click: (e) => click_to_copy(e.target, symbol.id)
							  }
							: {},
						{
							label: 'Duplicate',
							icon: 'bxs:duplicate',
							on_click: () => dispatch('duplicate')
						},
						{
							label: 'Rename',
							icon: 'ic:baseline-edit',
							on_click: toggle_name_input
						},
						{
							label: 'Download',
							icon: 'ic:baseline-download',
							on_click: () => dispatch('download')
						},
						{
							label: 'Delete',
							icon: 'ic:outline-delete',
							on_click: () => dispatch('delete')
						}
					]}
				/>
			</div>
		{/if}
	</header>
	<!-- svelte-ignore a11y-no-static-element-interactions -->
	<div class="symbol" use:watchPreview on:mousedown on:mouseup>
		{#if component_error}
			<div class="error" title={component_error}>
				<Icon icon="bxs:error" />
				<span>Preview unavailable</span>
			</div>
		{:else if previewReady}
			{#key componentCode}
				<IFrame {componentCode} {layoutLocked} />
			{/key}
		{/if}
	</div>
</div>

<style lang="postcss">
	.sidebar-symbol {
		--IconButton-opacity: 0;

		&:hover:not(.dragging) {
			--IconButton-opacity: 1;
		}

		header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			padding: 6px 0;
			color: #e7e7e7;
			transition: opacity 0.2s;

			.name {
				font-size: 13px;
				line-height: 16px;
			}

			.symbol-options {
				display: flex;
				align-items: center;
				color: #e7e7e7;

				:global(svg) {
					height: 1rem;
					width: 1rem;
				}
			}
		}
		.symbol {
			width: 100%;
			border-radius: 0.25rem;
			overflow: hidden;
			position: relative;
			cursor: grab;
			min-height: 2rem;
			transition: box-shadow 0.2s;
			border: 1px solid var(--color-gray-8);
		}
	}
	.error {
		display: flex;
		justify-content: center;
		height: 100%;
		position: absolute;
		inset: 0;
		align-items: center;
		background: #ff0000;
	}
	[contenteditable] {
		outline: 0 !important;
	}
</style>
