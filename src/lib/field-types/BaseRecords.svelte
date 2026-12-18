<script>
  import { createEventDispatcher, getContext } from 'svelte'
  import { readable } from 'svelte/store'

  export let field
  const dispatch = createEventDispatcher()
  const catalog = getContext('primo:bases') ?? readable({ bases: [] })
  const defaults = { base: '', order: 'created_at', direction: 'desc', limit: 10, scope: 'all', parent: null, filter: null }
  $: value = { ...defaults, ...(field.value && typeof field.value === 'object' ? field.value : {}) }
  $: base = $catalog.bases.find(({ id }) => id === value.base)
  $: scalarFields = (base?.fields ?? []).filter(({ type }) => ['text','number','switch','select','url'].includes(type))
  $: filterType = scalarFields.find(({ key }) => key === value.filter?.field)?.type ?? 'text'
  let parentSearch = ''
  let parents = []
  let parentFailure = ''
  let request = 0

  function set(change) {
    field.value = { ...value, ...change }
    dispatch('input', field)
  }

  function setFilter(change) {
    set({ filter: { field: 'name', operator: 'eq', value: '', ...value.filter, ...change } })
  }

  async function findParents() {
    const run = ++request
    parentFailure = ''
    try {
      const result = await $catalog.findRecords?.(base.parent_base, parentSearch)
      if (run === request) parents = result?.rows ?? []
    } catch (error) {
      if (run === request) parentFailure = error.message
    }
  }
</script>

<fieldset>
  <legend>{field.label || 'Base records'}</legend>
  <label>Base
    <select value={value.base} on:change={({ currentTarget }) => set({ ...defaults, base: currentTarget.value })}>
      <option value="">Choose a base</option>
      {#each $catalog.bases as item}<option value={item.id}>{item.name}</option>{/each}
    </select>
  </label>
  {#if base}
    <label>Records
      <select value={value.scope} on:change={({ currentTarget }) => set({ scope: currentTarget.value, parent: 'current' })}>
        <option value="all">All published records</option>
        <option value="roots">Root records</option>
        {#if base.parent_base}<option value="children">Children of a record</option>{/if}
      </select>
    </label>
    {#if value.scope === 'children'}
      <label>Parent
        <select value={value.parent ?? 'current'} on:change={({ currentTarget }) => set({ parent: currentTarget.value })}>
          <option value="current">Current record</option>
          {#if value.parent && value.parent !== 'current' && !parents.some(({ id }) => id === value.parent)}
            <option value={value.parent}>Saved parent</option>
          {/if}
          {#each parents as parent (parent.id)}<option value={parent.id}>{parent.name}</option>{/each}
        </select>
      </label>
      <label>Find a specific parent <input bind:value={parentSearch} on:input={findParents} /></label>
      {#if parentFailure}<p role="alert">{parentFailure}</p>{/if}
    {/if}
    <label>Sort by
      <select value={value.order} on:change={({ currentTarget }) => set({ order: currentTarget.value })}>
        <option value="created_at">Date created</option>
        <option value="name">Name</option>
        {#each scalarFields as field}<option value={field.key}>{field.label || field.key}</option>{/each}
      </select>
    </label>
    <label>Direction
      <select value={value.direction} on:change={({ currentTarget }) => set({ direction: currentTarget.value })}>
        <option value="desc">Descending</option><option value="asc">Ascending</option>
      </select>
    </label>
    <label>Limit <input type="number" min="1" max="100" value={value.limit}
      on:change={({ currentTarget }) => set({ limit: Number(currentTarget.value) })} /></label>
    <label>Filter by
      <select value={value.filter?.field ?? ''} on:change={({ currentTarget }) => {
        const key = currentTarget.value
        const type = scalarFields.find((field) => field.key === key)?.type
        set({ filter: key ? { field: key, operator: 'eq', value: type === 'number' ? 0 : type === 'switch' ? false : '' } : null })
      }}>
        <option value="">No filter</option><option value="name">Name</option>
        {#each scalarFields as field}<option value={field.key}>{field.label || field.key}</option>{/each}
      </select>
    </label>
    {#if value.filter}
      <label>Match
        <select value={value.filter.operator} on:change={({ currentTarget }) => setFilter({ operator: currentTarget.value })}>
          <option value="eq">Equals</option><option value="ne">Does not equal</option>
          {#if filterType === 'number'}<option value="gt">Greater than</option><option value="lt">Less than</option>
          {:else if filterType !== 'switch'}<option value="contains">Contains</option>{/if}
        </select>
      </label>
      <label>Filter value
        {#if filterType === 'switch'}
          <input type="checkbox" checked={Boolean(value.filter.value)}
            on:change={({ currentTarget }) => setFilter({ value: currentTarget.checked })} />
        {:else}
          <input type={filterType === 'number' ? 'number' : 'text'} value={value.filter.value}
            on:change={({ currentTarget }) => setFilter({ value: filterType === 'number' ? Number(currentTarget.value) : currentTarget.value })} />
        {/if}
      </label>
    {/if}
  {/if}
</fieldset>

<style>
  fieldset { display: grid; gap: .55rem; padding: .65rem; border: 1px solid #525866; }
  label { display: flex; justify-content: space-between; gap: .65rem; align-items: center; }
  select, input { border: 1px solid #656c79; border-radius: .2rem; background: #22242a; color: inherit; }
</style>
