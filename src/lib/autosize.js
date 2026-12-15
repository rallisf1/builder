/** @param {HTMLTextAreaElement} node */
export function autosize(node) {
	const { height, boxSizing, overflowY, resize } = node.style
	Object.assign(node.style, { boxSizing: 'border-box', overflowY: 'hidden', resize: 'none' })
	let width = node.clientWidth
	let frame = 0

	function measure() {
		frame = 0
		width = node.clientWidth
		if (!width) return
		node.style.height = 'auto'
		const borders = node.offsetHeight - node.clientHeight
		node.style.height = `${node.scrollHeight + borders}px`
	}

	function schedule() {
		if (!frame) frame = requestAnimationFrame(measure)
	}

	const observer = new ResizeObserver(() => {
		if (node.clientWidth !== width) schedule()
	})
	observer.observe(node)
	node.addEventListener('input', schedule)
	schedule()

	return {
		update: schedule,
		destroy() {
			cancelAnimationFrame(frame)
			observer.disconnect()
			node.removeEventListener('input', schedule)
			Object.assign(node.style, { height, boxSizing, overflowY, resize })
		}
	}
}
