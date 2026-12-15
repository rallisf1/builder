/**
 * @param {() => Worker} start
 * @returns {(payload: any) => Promise<any>}
 */
export function workerClient(start) {
	let worker
	let nextId = 0
	const pending = new Map()

	function connect() {
		const active = start()

		function stop(error) {
			if (active !== worker) return
			worker = undefined
			active.terminate()
			for (const { reject } of pending.values()) reject(error)
			pending.clear()
		}

		active.addEventListener('error', (event) => {
			stop(new Error(event.message || 'The compiler worker stopped'))
		})
		active.addEventListener('messageerror', () => {
			stop(new Error('Could not read the compiler worker response'))
		})
		active.addEventListener('message', ({ data }) => {
			if (active !== worker || !Array.isArray(data) || data.length < 2) return
			const [id, error, result] = data
			const request = pending.get(id)
			if (!request) return
			pending.delete(id)
			if (error) request.reject(new Error(error.message))
			else request.resolve(result)
		})
		return active
	}

	return (payload) => new Promise((resolve, reject) => {
		worker ??= connect()
		const id = nextId++
		pending.set(id, { resolve, reject })
		try {
			// The bundled CSS worker expects [id, payload] and returns [id, error, result].
			worker.postMessage([id, payload])
		} catch (error) {
			pending.delete(id)
			reject(error)
		}
	})
}
