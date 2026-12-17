<script>
	import { onDestroy, onMount } from 'svelte'
	import modal from '$lib/stores/app/modal'
	import { locale } from '$lib/stores/app/misc'
	import { code as pageCode } from '$lib/stores/app/activePage'
	import site from '$lib/stores/data/site'
	import { symbols } from '$lib/stores/actions'
	import { processCode } from '$lib/utils'
	import IFrame from './IFrame.svelte'

	export let symbol
	export let targetSite
	export let onAdded

	let adding = false
	let failure = ''
	let active = true
	let addButton
	onMount(() => addButton?.focus())
	onDestroy(() => { active = false })

	$: preview = processCode({
		component: {
			...symbol.code,
			css: (targetSite.code?.css || '') + ($pageCode.css || '') + (symbol.code?.css || ''),
			data: symbol.content?.[$locale] || symbol.content?.en || {},
		},
		hydrated: false,
	})

	async function addBlock() {
		if (adding || $site.id !== targetSite.id) return
		adding = true
		failure = ''
		try {
			const id = await symbols.copy_from_site(symbol)
			if (active && $site.id === targetSite.id && $modal.type === 'LIBRARY_BLOCK'
				&& $modal.componentProps.symbol?.id === symbol.id) {
				modal.hide()
				onAdded(id)
			}
		} catch (error) {
			failure = error.message
		} finally {
			adding = false
		}
	}
</script>

<div class="library-preview" role="dialog" aria-modal="true" aria-label="Block preview">
	<h2>{symbol.name || 'Block preview'}</h2>
	<div class="preview-content">
		{#await preview}
			<p role="status">Loading preview…</p>
		{:then result}
			{#if result.error}
				<p role="status">Preview unavailable. {result.error}</p>
			{:else}
				<IFrame componentCode={result} sandbox="allow-same-origin" />
			{/if}
		{:catch}
			<p role="status">Preview unavailable.</p>
		{/await}
	</div>
	{#if failure}<p role="alert">{failure}</p>{/if}
	<button type="button" bind:this={addButton} on:click={addBlock} disabled={adding} aria-busy={adding}>
		Add to {targetSite.name || targetSite.url}
	</button>
</div>

<style>
	.library-preview { display: grid; gap: 1rem; width: min(42rem, calc(100vw - 2rem)); max-height: 85vh; overflow: auto; padding: 1.25rem; background: #222; color: #fff; border-radius: 0.5rem; }
	h2 { font-size: 1.25rem; }
	.preview-content { overflow: auto; min-height: 4rem; max-height: 55vh; padding: 0.75rem; background: #181818; }
	button { justify-self: end; padding: 0.65rem 1rem; background: #39138a; color: #fff; border-radius: 0.25rem; font-weight: 600; }
	button:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
	button:disabled { opacity: 0.7; }
</style>
