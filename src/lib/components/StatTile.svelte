<script lang="ts">
	import type { Component } from 'svelte';

	type Props = {
		label: string;
		value: string;
		hint?: string;
		icon?: Component<{ class?: string; 'aria-hidden'?: 'true' }>;
	};

	let { label, value, hint, icon: Icon }: Props = $props();
</script>

<div class="card p-5">
	<dt class="flex items-center justify-between gap-2 text-sm font-medium text-fg-muted">
		{label}
		{#if Icon}<Icon class="size-4 text-fg-subtle" aria-hidden="true" />{/if}
	</dt>
	<dd class="mt-2 text-2xl font-semibold tracking-tight text-fg tabular-nums">{value}</dd>
	{#if hint}
		<dd class="mt-1 text-xs text-fg-muted">{hint}</dd>
	{/if}
</div>
