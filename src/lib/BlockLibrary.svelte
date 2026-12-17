<script>
	import { dataChanged } from '$lib/database'
	import modal from '$lib/stores/app/modal'
	import LibraryBlockPreview from './views/modal/ComponentLibrary/LibraryBlockPreview.svelte'

	export let sites = []
	export let targetSite
	export let onAdded

	let source = null
	let blocks
	$: if (source && !sites.some(({ id }) => id === source.id)) back()

	function back() {
		source = null
		blocks = null
	}

	function selectSite(site) {
		source = site
		blocks = dataChanged({
			table: 'symbols', action: 'select', match: { site: site.id },
			data: 'id, site, name, code, fields, content', order: ['index', { ascending: true }],
		})
	}

	function preview(symbol) {
		modal.show('LIBRARY_BLOCK', { symbol, targetSite, onAdded }, {
			component: LibraryBlockPreview,
			maxWidth: '44rem',
		})
	}
</script>

<div class="block-library">
	{#if source}
		<div class="library-navigation">
			<button type="button" class="back" on:click={back}>← Back to sites</button>
			<h3>{source.name || source.url}</h3>
		</div>
		{#await blocks}
			<p role="status">Loading blocks…</p>
		{:then items}
			{#if items?.length}
				<ul>
					{#each items as symbol (symbol.id)}
						<li><button type="button" on:click={() => preview(symbol)}>{symbol.name || 'Untitled block'}</button></li>
					{/each}
				</ul>
			{:else}
				<p>This site has no blocks.</p>
			{/if}
		{:catch}
			<p role="alert">Could not load this site’s blocks.</p>
			<button type="button" on:click={() => selectSite(source)}>Retry</button>
		{/await}
	{:else if sites.length}
		<ul aria-label="Other sites">
			{#each sites as site (site.id)}
				<li><button type="button" on:click={() => selectSite(site)}>{site.name || site.url} <span aria-hidden="true">›</span></button></li>
			{/each}
		</ul>
	{:else}
		<p>No other sites are available.</p>
	{/if}
</div>

<style>
	.block-library { overflow: auto; padding: 0 1.5rem 1rem; }
	.library-navigation { display: grid; gap: 0.75rem; margin-bottom: 0.75rem; }
	h3 { color: #e7e7e7; font-weight: 600; }
	p, .back { color: #aeb8ca; }
	.back { width: fit-content; }
	ul { list-style: none; display: grid; gap: 0.5rem; padding: 0; margin: 0; }
	li button { display: flex; justify-content: space-between; gap: 0.5rem; width: 100%; padding: 0.65rem 0.85rem; text-align: left; color: #e7e7e7; background: #292929; border-radius: 0.25rem; }
	button:hover { color: #fff; }
	button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
</style>
