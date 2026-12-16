<script>
	import _ from 'lodash-es'
	import { onDestroy, tick } from 'svelte'
	import { browser } from '$app/environment'
	import { fade } from 'svelte/transition'
	import { flip } from 'svelte/animate'
	import ComponentNode from './Layout/ComponentNode.svelte'
	import BlockToolbar from './Layout/BlockToolbar.svelte'
	import LockedOverlay from './Layout/LockedOverlay.svelte'
	import { dndzone, SHADOW_ITEM_MARKER_PROPERTY_NAME } from 'svelte-dnd-action'
	import { isEqual, cloneDeep } from 'lodash-es'
	import { code as siteCode } from '../../stores/data/site'
	import { locale, writingDirection, locked_blocks, showingIDE } from '../../stores/app/misc'
	import { active_page } from '../../stores/actions'
	import modal from '../../stores/app/modal'
	import {
		id as pageID,
		name as pageName,
		url as pageURL,
		fields as pageFields,
		code as pageCode,
		content as pageContent
	} from '../../stores/app/activePage'
	import sections from '../../stores/data/sections'
	import symbols from '../../stores/data/symbols'
	import { processCode, processCSS } from '../../utils'
	import { getPageData } from '../../stores/helpers'
	import { realtimeChanged } from '$lib/database'

	export let page

	let html_head = ''
	let html_below = ''

	$: set_page_content(page)
	set_page_content(page)
	async function set_page_content(page_data) {
		// if (!page_data) return
		// await tick()
		$sections = page_data.sections

		$pageID = page_data.id
		$pageName = page_data.name
		$pageURL = page_data.url
		$pageFields = page_data.fields
		$pageCode = page_data.code
		$pageContent = page_data.content
	}

	const cached = { pageCode: null, siteCode: null }
	let latest_run = 0
	let head_nodes = []
	let preview_style
	$: if (browser) set_page_html($pageCode, $siteCode)
	async function set_page_html(pageCode, siteCode) {
		if (isEqual(pageCode, cached.pageCode) && isEqual(siteCode, cached.siteCode)) return

		const this_run = ++latest_run

		cached.pageCode = cloneDeep(pageCode)
		cached.siteCode = cloneDeep(siteCode)
		const css = (await processCSS(siteCode.css + pageCode.css)) || ''
		if (latest_run !== this_run) return

		preview_style ??= document.createElement('style')
		preview_style.textContent = css
		if (!preview_style.isConnected) document.head.appendChild(preview_style)

		const data = getPageData({})
		const [head, below] = await Promise.all([
			processCode({
				component: {
					html: `<svelte:head>${siteCode.html.head}${pageCode.html.head}</svelte:head>`,
					css: '',
					js: '',
					data
				}
			}),
			processCode({
				component: {
					html: siteCode.html.below + pageCode.html.below,
					css: '',
					js: '',
					data
				}
			})
		])
		if (latest_run !== this_run) return
		if (!head.error) {
			append_to_head(head.head)
			document.head.appendChild(preview_style)
		} else {
			console.warn(head.error)
		}
		// html_below = !below.error ? below.html : ''
	}

	$: page_is_empty = $sections.length === 0

	let active_block
	function lock_block(block_id) {
		active_block = block_id
		void realtimeChanged({ active_block })
	}

	function unlock_block(block_id) {
		if (active_block !== block_id) return
		active_block = null
		void realtimeChanged({ active_block })
	}

	onDestroy(() => {
		latest_run++
		for (const node of head_nodes) node.remove()
		preview_style?.remove()
		if (active_block) unlock_block(active_block)
	})

	let draggable_sections = $sections.map((s) => ({ ...s, _drag_id: s.id }))
	$: refresh_sections($sections)
	async function refresh_sections(_) {
		draggable_sections = $sections.map((s) => ({ ...s, _drag_id: s.id }))
	}

	const flipDurationMs = 100

	let dragged_symbol = null
	function consider_dnd({ detail }) {
		dragged_symbol = detail.items
			.map((item, index) => ({ ...item, index }))
			.find((item) => item.isDndShadowItem)

		console.log({ detail, dragged_symbol })

		if (!dragged_symbol) return

		const is_site_symbol = $symbols.some((s) => s.id === dragged_symbol.id)
		if (is_site_symbol) {
			console.log('Site symbol')
			draggable_sections = detail.items
		} else {
			console.log('Primo symbol')
			dragged_symbol.is_primo_block = true
			draggable_sections = detail.items.map((item) => {
				if (item[SHADOW_ITEM_MARKER_PROPERTY_NAME]) {
					// currently dragged item
					console.log('adding primo symbol', item)
					return { ...item, primo_symbol: item }
				} else return item
			})
		}
	}

	async function change_blocks_in_editor(operation) {
		moving = true
		hide_block_toolbar()
		try {
			await operation()
		} catch (error) {
			window.alert(error.message)
		} finally {
			refresh_sections()
			setTimeout(() => { moving = false }, 300)
		}
	}

	async function finalize_dnd() {
		const block = dragged_symbol
		if (!block) return
		await change_blocks_in_editor(() => block.is_primo_block
			? active_page.add_primo_block(block, block.index) : active_page.add_block(block, block.index))
	}

	let hovered_block = null

	let block_toolbar_element
	let page_el
	let hovered_block_el

	let showing_block_toolbar = false
	async function show_block_toolbar() {
		showing_block_toolbar = true
		await tick()
		position_block_toolbar()
	}

	function position_block_toolbar() {
		if (!showing_block_toolbar || !hovered_block_el?.isConnected || !block_toolbar_element) return
		hovered_block_el.appendChild(block_toolbar_element)
		const { top, left, bottom, right } = hovered_block_el.getBoundingClientRect()
		const block_positions = {
			top: (top <= 56 ? 56 : top) + window.scrollY,
			bottom: bottom >= window.innerHeight ? 0 : window.innerHeight - bottom,
			left,
			right: window.innerWidth - right - window.scrollX
		}
		block_toolbar_element.style.top = `${block_positions.top}px`
		block_toolbar_element.style.bottom = `${block_positions.bottom}px`
		block_toolbar_element.style.left = `${block_positions.left}px`
		block_toolbar_element.style.right = `${block_positions.right}px`
	}

	function hide_block_toolbar() {
		showing_block_toolbar = false
	}

	function edit_component(block, showIDE = false) {
		lock_block(block.id)
		$showingIDE = showIDE
		modal.show(
			'COMPONENT_EDITOR',
			{
				tab: $showingIDE ? 'code' : 'content',
				component: block,
				header: {
					title: `Edit Block`,
					icon: $showingIDE ? 'fas fa-code' : 'fas fa-edit',
					onclose: () => {
						unlock_block(block.id)
					},
					button: {
						icon: 'fas fa-check',
						label: 'Save',
						onclick: async () => {
							if (active_block !== block.id) return
							unlock_block(block.id)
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

	let moving = false // workaround to prevent block toolbar from showing when moving blocks

	// using instead of <svelte:head> to enable script tags
	function append_to_head(code) {
		for (const node of head_nodes) node.remove()
		head_nodes = []
		// Create a temporary container to hold the parsed HTML
		const tempContainer = document.createElement('div')
		tempContainer.innerHTML = code

		// Iterate through the child nodes, and append them to the head
		Array.from(tempContainer.childNodes).forEach((child) => {
			if (child.tagName === 'SCRIPT') {
				// Handle script tags manually to ensure they are executed
				const script = document.createElement('script')
				script.textContent = child.textContent
				// Copy over all attributes from the original script tag, including 'src'
				Array.from(child.attributes).forEach((attr) => {
					script.setAttribute(attr.name, attr.value)
				})
				head_nodes.push(document.head.appendChild(script))
			} else {
				// Append other elements directly
				head_nodes.push(document.head.appendChild(child))
			}
		})
	}
</script>

<!-- Block Buttons -->
{#if showing_block_toolbar}
	<BlockToolbar
		bind:node={block_toolbar_element}
		id={hovered_block.id}
		i={$sections.findIndex(({ id }) => id === hovered_block.id)}
		on:delete={() => change_blocks_in_editor(() => active_page.delete_block(hovered_block.id))}
		on:duplicate={() => change_blocks_in_editor(() => active_page.duplicate_block(hovered_block.id))}
		on:edit-code={() => edit_component(hovered_block, true)}
		on:edit-content={() => edit_component(hovered_block)}
		on:moveUp={() => change_blocks_in_editor(() => active_page.move_block(hovered_block, -1))}
		on:moveDown={() => change_blocks_in_editor(() => active_page.move_block(hovered_block, 1))}
	/>
{/if}

<!-- Page Blocks -->
<div
	id="page"
	bind:this={page_el}
	on:scroll={hide_block_toolbar}
	lang={$locale}
	dir={$writingDirection}
	use:dndzone={{
		items: draggable_sections,
		flipDurationMs,
		morphDisabled: true,
		dragDisabled: true
	}}
	on:consider={consider_dnd}
	on:finalize={finalize_dnd}
>
	{#each draggable_sections as block (block.id)}
		<!-- svelte-ignore a11y-no-static-element-interactions -->
		<!-- svelte-ignore a11y-mouse-events-have-key-events -->
		{@const locked = $locked_blocks.find((entry) => entry.block_id === block.id)}
		<div
			in:fade={{ duration: 100 }}
			class="section"
			id="section-{block.id.split('-')[0]}"
			class:locked={Boolean(locked)}
			data-block={block.symbol}
			on:mousemove={() => {
				if (!moving && !showing_block_toolbar) {
					show_block_toolbar()
				}
			}}
			on:mouseenter={async ({ target }) => {
				hovered_block = block
				hovered_block_el = target
				if (!moving) {
					show_block_toolbar()
				}
			}}
			on:mouseleave={hide_block_toolbar}
			animate:flip={{ duration: flipDurationMs }}
			style="min-height: 3rem;overflow:hidden;position: relative;"
		>
			{#if block[SHADOW_ITEM_MARKER_PROPERTY_NAME]}
				<div class="block-placeholder">
					<ComponentNode
						primo_symbol={block.primo_symbol}
						block={{
							...block,
							symbol: block.id
						}}
					/>
				</div>
			{:else}
				{#if locked}
					<LockedOverlay {locked} />
				{/if}
				<ComponentNode
					{block}
					on:lock={() => lock_block(block.id)}
					on:unlock={() => unlock_block(block.id)}
					on:resize={() => {
						if (showing_block_toolbar) {
							position_block_toolbar()
						}
					}}
				/>
			{/if}
		</div>
	{/each}
</div>
{@html html_below || ''}

<!-- Empty State -->
{#if page_is_empty}
	<div class="empty-state">This is an empty page</div>
{/if}

<style lang="postcss">
	#page {
		border-top: 0;
		height: calc(100vh - 54px);
		overflow: auto;
	}
	.empty-state {
		position: absolute;
		inset: 0;
		display: flex;
		justify-content: center;
		align-items: center;
		color: var(--color-gray-4);
		pointer-events: none;
		z-index: -2;
		font-family: Inter, sans-serif;
		color: #999;
		z-index: 1;
		text-align: center;
	}
	.block-placeholder {
		position: absolute;
		inset: 0;
		visibility: visible;
		margin: 0;
		display: flex;
		align-items: center;
		box-shadow: inset 0 0 0 calc(4px) var(--color-gray-8);

		:global(.node) {
			position: absolute;
		}

		&::after {
			content: '';
			position: absolute;
			inset: 0;
			background: rgba(0, 0, 0, 0.75);
			z-index: 99;
		}
	}
</style>
