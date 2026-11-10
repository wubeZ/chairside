<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	type Props = {
		icon: Component<{ class?: string; 'aria-hidden'?: 'true' }>;
		title: string;
		description?: string;
		children?: Snippet;
	};

	let { icon: Icon, title, description, children }: Props = $props();
</script>

<div class="flex flex-col items-center px-6 py-12 text-center">
	<div class="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-fg-muted">
		<Icon class="size-6" aria-hidden="true" />
	</div>
	<p class="font-semibold text-fg">{title}</p>
	{#if description}
		<p class="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>
	{/if}
	{#if children}
		<div class="mt-4 flex flex-wrap justify-center gap-2">{@render children()}</div>
	{/if}
</div>
