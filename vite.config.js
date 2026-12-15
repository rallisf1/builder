import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

/** @type {import('vite').UserConfig} */
export default defineConfig({
	plugins: [sveltekit()],
	worker: { format: 'es' },
	// Rollup loads its WASM beside the module, so it must keep its original URL in dev.
	optimizeDeps: { exclude: ['@rollup/browser'] },
	test: {
		include: ['src/**/*.{test,spec}.{js,ts}']
	}
});
