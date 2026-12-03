<script>
	export let value
	export let ancestors = []
	let open = false
	$: branch = value !== null && typeof value === 'object'
	$: cyclic = branch && ancestors.includes(value)
</script>

{#if cyclic}
	<span>[Circular]</span>
{:else if branch}
	<details bind:open>
		<summary>{Array.isArray(value) ? `Array(${value.length})` : 'Object'}</summary>
		{#if open}
			<dl>
				{#each Object.entries(value) as [key, child] (key)}
					<dt>{key}</dt>
					<dd><svelte:self value={child} ancestors={[...ancestors, value]} /></dd>
				{/each}
			</dl>
		{/if}
	</details>
{:else}
	<span>{typeof value === 'string' ? JSON.stringify(value) : String(value)}</span>
{/if}

<style>
	dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0.25rem 0.5rem; margin-inline-start: 1rem; }
	dd { margin: 0; }
	summary { cursor: pointer; }
</style>
