<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ChevronLeft } from '@lucide/svelte';

	type Props = {
		title: string;
		/** A short line above the title, such as today's date. */
		eyebrow?: string;
		description?: string;
		back?: { href: string; label: string };
		actions?: Snippet;
	};

	let { title, eyebrow, description, back, actions }: Props = $props();
</script>

<header class="mb-6">
	{#if back}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass resolved paths -->
		<a
			href={back.href}
			class="mb-2 inline-flex items-center gap-1 text-sm font-medium text-fg-muted hover:text-fg"
		>
			<ChevronLeft class="size-4" aria-hidden="true" />
			{back.label}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/if}
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div class="min-w-0">
			{#if eyebrow}
				<p class="mb-1 text-sm font-medium text-accent-text">{eyebrow}</p>
			{/if}
			<h1 class="page-title">{title}</h1>
			{#if description}
				<p class="mt-1 text-sm text-fg-muted">{description}</p>
			{/if}
		</div>
		{#if actions}
			<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>
		{/if}
	</div>
</header>
