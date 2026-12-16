<script>
	import Item from './Item.svelte'
	import { PrimaryButton } from '$lib/components/buttons'
	import pages from '$lib/stores/data/pages'
	import { pages as actions } from '$lib/stores/actions'
	import { id as activePageID } from '$lib/stores/app/activePage'
	import PageForm from './PageForm.svelte'

	async function create_page(new_page) {
		try {
			await actions.create(new_page)
			creating_page = false
		} catch (error) {
			window.alert(error.message)
		}
	}

	async function delete_page(page_id) {
		try {
			await actions.delete(page_id)
		} catch (error) {
			window.alert(error.message)
		}
	}

	let creating_page = false
	$: pagesByParent = groupPages($pages)

	function groupPages(items) {
		const groups = new Map()
		for (const page of items) {
			const parent = page.parent || null
			if (!groups.has(parent)) groups.set(parent, [])
			groups.get(parent).push(page)
		}
		return groups
	}
</script>

<ul class="page-list root">
	{#each pagesByParent.get(null) ?? [] as page (page.id)}
		<li>
			<Item
				{page}
				{pagesByParent}
				active={$activePageID === page.id}
				on:create={({ detail: page }) => create_page(page)}
				on:delete={({ detail: page }) => delete_page(page.id)}
			/>
		</li>
	{/each}
	{#if creating_page}
		<li>
			<PageForm
				on:create={({ detail: new_page }) => {
					create_page(new_page)
				}}
			/>
		</li>
	{/if}
</ul>
{#if !creating_page}
	<PrimaryButton
		on:click={() => (creating_page = true)}
		label="Create Page"
		icon="akar-icons:plus"
	/>
{/if}

<style lang="postcss">
	ul.page-list {
		display: grid;
		color: var(--primo-color-white);
		background: #1a1a1a;
		border-radius: var(--primo-border-radius);
		margin-bottom: 1rem;

		&.root > li:not(:first-child) {
			border-top: 1px solid #222;
		}
	}
	#duplicate label {
		display: flex;
		gap: 0.5rem;
		margin: 0.25rem 0;
	}
	form {
		padding: 0.25rem;
		display: grid;
		gap: 0.5rem;
		max-width: 450px;
		padding: 0.825rem 1.125rem;
		margin-bottom: 0.5rem;
	}
</style>
