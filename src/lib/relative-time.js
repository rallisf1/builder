const formatter = new Intl.RelativeTimeFormat('en')
const day = 86_400_000
/** @type {[Intl.RelativeTimeFormatUnit, number][]} */
const units = [
	['year', 365 * day],
	['month', 365 * day / 12],
	['week', 7 * day],
	['day', day],
	['hour', 3_600_000],
	['minute', 60_000],
	['second', 1_000]
]

/** @param {Date | string | number} timestamp */
export function formatRelativeTime(timestamp, now = Date.now()) {
	const time = typeof timestamp === 'string' && /^\d+$/.test(timestamp)
		? Number(timestamp)
		: new Date(timestamp).getTime()
	const elapsed = time - now
	if (!Number.isFinite(elapsed)) return ''
	if (Math.abs(elapsed) < 10_000) return elapsed > 0 ? 'right now' : 'just now'

	const [unit, size] = units.find(([, size]) => Math.abs(elapsed) >= size)
	return formatter.format(Math.trunc(elapsed / size), unit)
}
