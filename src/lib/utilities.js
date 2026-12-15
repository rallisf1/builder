import _ from 'lodash-es'

const alphabet = 'abcdefghijklmnopqrstuvwxyz'

export function createUniqueID(length = 5) {
	const bytes = new Uint8Array(32)
	const limit = 256 - (256 % alphabet.length)
	let id = ''
	while (id.length < length) {
		crypto.getRandomValues(bytes)
		for (const byte of bytes) {
			if (byte >= limit) continue
			id += alphabet[byte % alphabet.length]
			if (id.length === length) break
		}
	}
	return id
}

export function createUUID() {
	if (globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID()

	// randomUUID requires a secure context, while getRandomValues also works over HTTP.
	const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
	bytes[6] = (bytes[6] & 0x0f) | 0x40
	bytes[8] = (bytes[8] & 0x3f) | 0x80
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
	return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

// https://stackoverflow.com/a/21071454
export function move(array, from, to) {
	if (to === from) return array

	var target = array[from]
	var increment = to < from ? -1 : 1

	for (var k = from; k != to; k += increment) {
		array[k] = array[k + increment]
	}
	array[to] = target
	return array
}

export function replaceDashWithUnderscore(str) {
	return str.replace(/-/g, '_').replace(/ /g, '_').toLowerCase()
}

export function validate_url(url) {
	return url
		.replace(/\s+/g, '-')
		.replace(/[^0-9a-z\-._]/gi, '')
		.toLowerCase()
}

export function content_editable(element, params) {
	let value = element.textContent
	element.contentEditable = true
	element.spellcheck = false

	element.onfocus = () => {
		const range = document.createRange()
		const sel = window.getSelection()
		range.setStart(element, 1)
		range.collapse(true)

		sel?.removeAllRanges()
		sel?.addRange(range)
	}

	if (params.autofocus) element.focus()

	element.onkeydown = (e) => {
		if (e.code === 'Enter') {
			e.preventDefault()
			e.target?.blur()
			params.on_submit(value)
		}
	}

	element.onkeyup = (e) => {
		value = e.target.textContent
		params.on_change(value)
	}
}

// detect whether the mouse is hovering outside of an element
export function hovering_outside(event, element) {
	if (!element) return false
	const rect = element.getBoundingClientRect()
	const is_outside =
		event.x >= Math.floor(rect.right) ||
		event.y >= Math.floor(rect.bottom) ||
		event.x <= Math.floor(rect.left) ||
		event.y <= Math.floor(rect.top)
	return is_outside
}

export function swap_array_item_index(arr, from, to) {
	let new_array = _.cloneDeep(arr)
	new_array[from] = arr[to]
	new_array[to] = arr[from]
	return new_array
}

export function clickOutside(node) {
	const handleClick = (event) => {
		if (node && !node.contains(event.target) && !event.defaultPrevented) {
			node.dispatchEvent(new CustomEvent('click_outside', node))
		}
	}

	document.addEventListener('click', handleClick, true)

	return {
		destroy() {
			document.removeEventListener('click', handleClick, true)
		}
	}
}

export function click_to_copy(node, value = null) {
	navigator.clipboard.writeText(value || node.innerText)
	node.addEventListener('click', () => {
		node.style.opacity = '0.5'
	})
}
