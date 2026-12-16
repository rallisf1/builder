import { describe, it, expect, vi } from 'vitest';
import { cacheStyles } from './lib/compiler/compile.js';

describe('sum test', () => {
	it('adds 1 + 2 to equal 3', () => {
		expect(1 + 2).toBe(3);
	});
});

describe('build-local CSS cache', () => {
	it('reuses exact inputs within one build and starts fresh for the next build', async () => {
		const compile = vi.fn(async (css) => css.trim())
		const style = cacheStyles(compile)

		const first = style(' p {} ')
		expect(style(' p {} ')).toBe(first)
		expect(await first).toBe('p {}')
		expect(await style('p {}')).toBe('p {}')
		expect(await style()).toBe('')
		expect(await style('')).toBe('')
		expect(compile).toHaveBeenCalledTimes(3)

		expect(await cacheStyles(compile)('p {}')).toBe('p {}')
		expect(compile).toHaveBeenCalledTimes(4)
	})

	it('allows another attempt after a failed compile', async () => {
		const compile = vi.fn()
			.mockRejectedValueOnce(new Error('CSS failed'))
			.mockResolvedValueOnce('p {}')
		const style = cacheStyles(compile)

		await expect(style('p {}')).rejects.toThrow('CSS failed')
		expect(await style('p {}')).toBe('p {}')
		expect(compile).toHaveBeenCalledTimes(2)
	})
})
