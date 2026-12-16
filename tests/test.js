import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('Navigates to root-level page', async ({ page }) => {
	await page.goto('/theme-nonprofit')
	await page.locator('#toolbar--pages').click()
	await page.getByRole('link', { name: 'About /about', exact: true }).click()
	await expect(page).toHaveURL('/theme-nonprofit/about')
})

test('Navigates to child-level page', async ({ page }) => {
	await page.goto('/theme-nonprofit')
	await page.locator('#toolbar--pages').click()
	await page.getByRole('link', { name: 'Blog Post /blog-post', exact: true }).click()
	await expect(page).toHaveURL('/theme-nonprofit/blog/blog-post')
})

test('Edits Site CSS', async ({ page, context }) => {
	// Use the installed runtime sources for browser compilation in this test.
	const runtimeModule = /^https:\/\/cdn\.jsdelivr\.net\/npm\/(svelte|clsx|devalue)(?:@[^/]+)?\/(.+)$/
	await context.route(runtimeModule, async (route) => {
		const [, name, path] = route.request().url().match(runtimeModule)
		const headers = { 'Access-Control-Allow-Origin': '*' }
		try {
			const body = await readFile(new URL('../node_modules/' + name + '/' + path, import.meta.url))
			await route.fulfill({ body, headers })
		} catch (error) {
			if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error
			await route.fulfill({ status: 404, headers })
		}
	})

	await page.goto('/theme-minimal')
	await page.getByRole('button', { name: 'Site', exact: true }).click()
	await page.getByRole('button', { name: 'Code', exact: true }).click()
	const editor = page.locator('.codemirror-container.css .cm-content')
	await editor.press('ControlOrMeta+a')
	await page.keyboard.insertText('#page { font-size: 80px; }')
	await expect(editor).toHaveText('#page { font-size: 80px; }')
	await page.getByRole('button', { name: 'Save', exact: true }).click()
	await expect(page.locator('#page')).toHaveCSS('font-size', '80px')
})

test('Creates a new page', async ({ page }) => {
	await page.goto('/theme-nonprofit')
	await page.locator('#toolbar--pages').click()
	await page.getByRole('button', { name: 'Create Page', exact: true }).click()
	await page.getByRole('textbox', { name: 'Page Name', exact: true }).fill('Blank Page')

	const source = page.getByRole('combobox', { name: 'Create from', exact: true })
	await source.selectOption({ label: 'Blank' })
	await page.locator('form').filter({ has: source }).getByRole('button').click()
	await expect(page.getByRole('link', { name: 'Blank Page /blank-page', exact: true })).toBeVisible()

	await page.getByRole('button', { name: 'Create Page', exact: true }).click()
	await page.getByRole('textbox', { name: 'Page Name', exact: true }).fill('Blank Page')
	await expect(page.getByText('That page URL is already in use.', { exact: true })).toBeVisible()
	await expect(page.locator('form').filter({ has: source }).getByRole('button')).toBeDisabled()
})
