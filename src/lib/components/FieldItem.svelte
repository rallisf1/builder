<script>
	import _, { cloneDeep, chain as _chain, isEqual } from 'lodash-es'
	import { getContext } from 'svelte'
	import { autosize } from '$lib/autosize'
	import { createEventDispatcher } from 'svelte'
	const dispatch = createEventDispatcher()

	import EditField from '$lib/components/inputs/EditField.svelte'
	import fieldTypes from '$lib/stores/app/fieldTypes'
	import SelectField from '$lib/field-types/SelectField.svelte'
	import { getEmptyValue } from '$lib/utils'

	export let level = 0
	export let field
	export let isFirst
	export let isLast
	export let options = []
	export let top_level = true
	export let allowBaseRecords = false
	export let collectionSchema = false
	const bases = getContext('primo:bases')

	function validateFieldKey(key) {
		// replace dash and space with underscore
		return key.replace(/-/g, '_').replace(/ /g, '_').toLowerCase()
	}

	function dispatchUpdate() {
		// prevent fields from being saved with invalid values
		const updated_field = cloneDeep(field)
		updated_field.value = fix_field_values(updated_field)
		dispatch('input', updated_field)
	}

	function fix_group_value(field) {
		const valid_value = valid_field_value(field.type, field.value)
		if (!valid_value) return getEmptyValue(field)

		const updated_field_value = _.cloneDeep(field.value)
		for (let subfield of field.fields) {
			if (subfield.type === 'repeater') {
				updated_field_value[subfield.key] = fix_repeater_value(subfield)
			} else if (subfield.type === 'group') {
				updated_field_value[subfield.key] = fix_group_value(subfield)
			} else {
				const subfield_value = updated_field_value[subfield.key]
				const valid_value = valid_field_value(subfield.type, subfield_value)
				if (!valid_value) {
					updated_field_value[subfield.key] = getEmptyValue(subfield)
				}
			}
		}
		return updated_field_value
	}

	function fix_repeater_value(field) {
		if (!valid_field_value(field.type, field.value)) return getEmptyValue(field)

		const updated_field_value = _.cloneDeep(field.value).map((item) => {
			for (let subfield of field.fields) {
				if (subfield.type === 'repeater') {
					item[subfield.key] = fix_repeater_value(subfield)
				} else if (subfield.type === 'group') {
					item[subfield.key] = fix_group_value(subfield)
				} else {
					const subfield_value = item[subfield.key]
					const valid_value = valid_field_value(subfield.type, subfield_value)
					if (!valid_value) {
						item[subfield.key] = getEmptyValue(subfield)
					}
				}
			}
			return item
		})

		return updated_field_value
	}

	function fix_field_values(field) {
		if (field.type === 'repeater') {
			return fix_repeater_value(field)
		} else if (field.type === 'group') {
			return fix_group_value(field)
		} else {
			const valid_value = valid_field_value(field.type, field.value)
			if (!valid_value) {
				return getEmptyValue(field)
			} else return field.value
		}
	}

	function valid_field_value(type, field_value) {
		if (field_value === undefined) return false
		if (type === 'repeater') {
			return Array.isArray(field_value)
		} else if (type === 'group') {
			return typeof field_value === 'object' && !Array.isArray(field_value)
		} else if (type === 'image') {
			return typeof field_value === 'object' && 'url' in field_value && 'alt' in field_value
		} else if (type === 'link') {
			return typeof field_value === 'object' && 'url' in field_value && 'label' in field_value
		} else if (type === 'markdown') {
			return typeof field_value === 'object' && 'markdown' in field_value && 'html' in field_value
		} else if (type === 'base-records') {
			return typeof field_value === 'object' && field_value !== null && !Array.isArray(field_value)
		} else if (type === 'text') {
			return typeof field_value === 'string'
		} else if (type === 'url') {
			return typeof field_value === 'string'
		} else if (type === 'number') {
			return typeof field_value === 'number'
		} else if (type === 'switch') {
			return typeof field_value === 'boolean'
		} else {
			console.warn('Unhandled field type', type, field_value)
			return true
		}
	}

	$: visibilityOptions = field.fields
		.filter((f) => f.type === 'select')
		.map((f) => ({
			label: f.label,
			key: f.key,
			options: f.options.options || []
		}))

	// Auto-fill key when setting label
	let key_edited = false

</script>

<EditField
	{level}
	{isFirst}
	{isLast}
	{top_level}
	has_subfields={field.type === 'group' || field.type === 'repeater'}
	minimal={field.type === 'info'}
	showDefaultValue={['content', 'number', 'url', 'select', 'text'].includes(field.type)}
	showVisibilityOptions={field.type !== 'select' && options.length > 0 ? options : false}
	on:duplicate={() => dispatch('duplicate', field)}
	on:delete={() => dispatch('delete', field)}
	on:move={({ detail: direction }) => dispatch('move', { field, direction })}
>
	<select
		on:change={({ target }) => {
			field = {
				...field,
				type: target.value
			}
			dispatchUpdate()
		}}
		value={field.type}
		slot="type"
	>
		{#each $fieldTypes.filter((field) => (field.id !== 'base-records' || (bases && allowBaseRecords && level === 0))
			&& (!collectionSchema || field.id !== 'info')) as field}
			<option value={field.id}>{field.label}</option>
		{/each}
	</select>
	<textarea
		use:autosize={field.options.info || ''}
		slot="main"
		class="info"
		value={field.options.info || ''}
		on:input={({ target }) => {
			field.options.info = target.value
			dispatchUpdate()
		}}
	/>
	<input
		class="input label-input"
		type="text"
		placeholder="Heading"
		bind:value={field.label}
		on:input={({ target }) => {
			if (!key_edited) {
				field.key = validateFieldKey(target.value)
			}
			dispatchUpdate()
		}}
		slot="label"
	/>
	<input
		class="input key-input"
		type="text"
		placeholder="heading"
		value={field.key}
		on:input={({ target }) => {
			key_edited = true
			field.key = validateFieldKey(target.value)
			dispatchUpdate()
		}}
		slot="key"
	/>
	<input
		class="input key-input"
		type="text"
		placeholder="Lorem ipsum"
		value={field.default}
		on:input={({ target }) => {
			field.default = target.value
			dispatchUpdate()
		}}
		slot="default-value"
	/>
	<select
		on:change={({ target }) => {
			field = {
				...field,
				options: {
					...field.options,
					hidden: target.value
				}
			}
			dispatchUpdate()
		}}
		value={field.options.hidden || '__show'}
		slot="hide"
	>
		<option value="__show">Always</option>
		{#each options as item}
			<optgroup label={item.label}>
				{#each item.options as option}
					<option value={option.value}>{option.label}</option>
				{/each}
			</optgroup>
		{/each}
	</select>
	<div slot="toggle">
		{#if getContext('show_static_field')}
			<label class="static-switch">
				<span>Static</span>
				<input
					type="checkbox"
					role="switch"
					checked={field.is_static}
					on:change={({ currentTarget }) => {
						field.is_static = currentTarget.checked
						dispatchUpdate()
					}}
				/>
			</label>
		{/if}
	</div>

	{#each field.fields as subfield, i (subfield.id)}
		<svelte:self
			field={cloneDeep(subfield)}
			isFirst={i === 0}
			isLast={i === field.fields.length - 1}
			options={visibilityOptions}
			top_level={false}
			{collectionSchema}
			level={level + 1}
			on:delete
			on:move
			on:createsubfield
			on:input={({ detail: updatedSubfield }) => {
				field.fields = field.fields.map((subfield) =>
					subfield.id === updatedSubfield.id ? updatedSubfield : subfield
				)
				dispatchUpdate()
			}}
		/>
	{/each}
	{#if field.type === 'repeater' || field.type === 'group'}
		<button
			type="button"
			class="subfield-button"
			data-level={level}
			on:click={() => dispatch('createsubfield', field)}
		>
			Create Subfield
		</button>
	{/if}
</EditField>
{#if field.type === 'select'}
	<SelectField {field} {level} on:input={dispatchUpdate} />
{/if}

<style lang="postcss">
	.static-switch {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		cursor: pointer;

		input {
			appearance: none;
			width: 2rem;
			height: 1.125rem;
			border-radius: 1rem;
			background: var(--color-gray-7);
			cursor: pointer;

			&::before {
				content: '';
				display: block;
				margin: 0.1875rem;
				width: 0.75rem;
				height: 0.75rem;
				border-radius: 50%;
				background: var(--primo-color-white, white);
				transition: transform 0.1s;
			}

			&:checked {
				background: var(--primo-color-brand);
			}

			&:checked::before {
				transform: translateX(0.875rem);
			}

			&:focus-visible {
				outline: 2px solid currentColor;
				outline-offset: 2px;
			}
		}
	}

	select[slot='hide'] {
		background: transprarent;
		border: 1px solid #333333;
		padding: 0.25rem;
	}
	select[slot='type'] {
		height: 100%;
		width: 100%;
		border: 1px solid #333333;
		border-radius: 0.25rem;
		background: #1f1f1f;
		color: #b6b6b6;
		font-size: var(--font-size-2);
		font-weight: 400;
		padding: 0.5rem;
	}
	.info {
		border: 1px solid #333333;
		background: transparent;
		color: var(--color-gray-2);
		padding: 0.5rem 0.75rem;
		border-radius: 0.25rem;
		width: 100%;
		font-size: 0.875rem;
	}
	.subfield-button {
		width: 100%;
		border-radius: 0.25rem;
		margin-top: 10px;
		padding: 0.45rem 1rem;
		font-size: var(--font-size-2);
		background-color: #292929;
		color: var(--color-gray-2);
		transition: var(--transition-colors);
		outline: 0;
		display: block;

		&:hover {
			background: #333333;
		}
		/* &:focus {
      background: var(--color-gray-8);
    } */
	}

	.input {
		border: 1px solid #333333;
		background: #1f1f1f;
		padding: 0.5rem 0.75rem;
		border-radius: 0.25rem;
		height: 100%;
		font-size: var(--font-size-2);
		color: #858585;

		&::placeholder {
			color: var(--color-gray-7);
		}
		&:focus {
			outline: 0;
			border: 1px solid #b5b5b5;
			transition: 0.3s;
			color: #b6b6b6;
		}
	}
</style>
