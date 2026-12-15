/** @param {Blob} blob @param {string} filename */
export function downloadBlob(blob, filename) {
	const url = URL.createObjectURL(blob)
	const link = document.createElement('a')
	link.href = url
	link.download = filename
	link.hidden = true
	document.body.append(link)
	link.click()
	link.remove()
	// Let the browser finish opening the object URL before releasing it.
	setTimeout(() => URL.revokeObjectURL(url), 40_000)
}
