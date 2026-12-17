<script>
	import { onDestroy } from 'svelte'
	import Spinner from '../../../components/misc/Spinner.svelte'
	import { componentPreview } from '../../../components/misc/misc'

	export let componentCode
	export let height = 0
	export let layoutLocked = false
	export let sandbox = undefined

	let container
	let iframe
	let iframeLoaded = false
	let scaleRatio = 1
	let containerHeight = 0
	let observer

	$: observePreview(container, iframe)
	$: if (!layoutLocked) measure(container, iframe)

	function measure(target, frame) {
		const body = frame?.contentDocument?.body
		if (!target || !body?.hasChildNodes() || layoutLocked || !frame.clientWidth) return
		scaleRatio = target.clientWidth / frame.clientWidth
		containerHeight = body.scrollHeight
		height = containerHeight * scaleRatio
		iframeLoaded = true
	}

	function observePreview(target, frame) {
		observer?.disconnect()
		observer = undefined
		if (!target || !frame || typeof ResizeObserver === 'undefined') return
		const active = new ResizeObserver(() => {
			if (active === observer) measure(target, frame)
		})
		observer = active
		active.observe(target)
		active.observe(frame)
	}

	onDestroy(() => {
		observer?.disconnect()
		observer = undefined
	})
</script>

<svelte:window on:resize={() => measure(container, iframe)} />

<div class="IFrame">
	{#if !iframeLoaded}
		<div class="spinner-container">
			<Spinner />
		</div>
	{/if}
	<div
		bind:this={container}
		class="iframe-container"
		style:height="{containerHeight * scaleRatio}px"
	>
		{#if componentCode}
			<iframe
				class:fadein={iframeLoaded}
				style:transform="scale({scaleRatio})"
				style:height={100 / scaleRatio + '%'}
				scrolling="no"
				title="Preview HTML"
				{sandbox}
				on:load={() => measure(container, iframe)}
				srcdoc={componentPreview(componentCode)}
				bind:this={iframe}
			></iframe>
		{/if}
	</div>
</div>

<style lang="postcss">
	.IFrame {
		position: relative;
		inset: 0;
		/* height: 100%; */
	}

	.spinner-container {
		--Spinner-size: 1rem;
		width: 100%;
		height: 100%;
		position: absolute;
		left: 0;
		top: 0;
		display: flex;
		justify-content: center;
		align-items: center;
		z-index: 50;
	}
	.iframe-container {
		/* background: var(--primo-color-white); */
		/* position: absolute; */
		inset: 0;
		/* height: 100%; */

		iframe {
			opacity: 0;
			transition: opacity 0.2s;
			position: absolute;
			top: 0;
			left: 0;
			pointer-events: none;
			width: 100vw;
			transform-origin: top left;
			height: 100%;

			&.fadein {
				opacity: 1;
			}
		}
	}
</style>
